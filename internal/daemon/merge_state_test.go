package daemon

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kewtree1408/kaban/internal/ticket"
)

func mergeStateFixture(t *testing.T, status, branch string) *testHarness {
	t.Helper()
	h := newHarness(t)
	mustGit(t, h.repoDir, "switch", "-c", "kaban/work")
	require.NoError(t, os.WriteFile(filepath.Join(h.repoDir, "work.txt"), []byte("ticket work\n"), 0o600))
	mustGit(t, h.repoDir, "add", "work.txt")
	mustGit(t, h.repoDir, "commit", "-m", "ticket work")
	mustGit(t, h.repoDir, "switch", "main")
	body := h.taskMD("tst-merge", status, "one-stage")
	if branch != "" {
		body = strings.Replace(body, "---\n# ", "branch: "+branch+"\n---\n# ", 1)
	}
	h.writeTicket("tst-merge.md", body)
	return h
}

func TestRefreshMergeStates(t *testing.T) {
	for _, tc := range []struct {
		name, status, branch, initial string
		change                        string
		after                         string
		event                         bool
	}{
		{name: "ahead", status: "done", branch: "kaban/work", initial: "unmerged"},
		{name: "merge", status: "done", branch: "kaban/work", initial: "unmerged", change: "merge", after: "merged", event: true},
		{name: "human review", status: "human_review", branch: "kaban/work"},
		{name: "branchless", status: "done"},
		{name: "base edit", status: "done", branch: "kaban/work", initial: "unmerged", change: "base", event: true},
		{name: "leaves done", status: "done", branch: "kaban/work", initial: "unmerged", change: "status"},
		{name: "ref disappears", status: "done", branch: "kaban/work", initial: "unmerged", change: "delete", event: true},
		{name: "ticket branch checked out", status: "done", branch: "kaban/work", initial: "unmerged", change: "checkout", event: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h := mergeStateFixture(t, tc.status, tc.branch)
			d := h.newDaemon(h.cfg)
			require.NoError(t, d.initialScan(h.tasksDir))
			const id = "tst-merge"
			assertState := func(want string) {
				t.Helper()
				info, err := d.GetTicket(id)
				require.NoError(t, err)
				require.Equal(t, want, info.MergeState)
				if want != "" {
					require.Equal(t, "main", info.MergeTarget)
					return
				}
				body, err := json.Marshal(info)
				require.NoError(t, err)
				require.NotContains(t, string(body), `"merge_state"`)
				require.NotContains(t, string(body), `"merge_target"`)
			}
			d.refreshMergeStates(t.Context())
			assertState(tc.initial)
			events, unsubscribe := d.Subscribe()
			defer unsubscribe()
			switch tc.change {
			case "merge":
				mustGit(t, h.repoDir, "merge", "--ff-only", "kaban/work")
			case "delete":
				mustGit(t, h.repoDir, "branch", "-D", "kaban/work")
			case "checkout":
				mustGit(t, h.repoDir, "switch", "kaban/work")
			case "base":
				d.mu.Lock()
				d.tickets[id].ticket.BaseBranch = "missing"
				d.mu.Unlock()
				assertState("")
			case "status":
				d.mu.Lock()
				d.tickets[id].ticket.Status = ticket.StatusHumanReview
				d.mu.Unlock()
			}
			d.refreshMergeStates(t.Context())
			want := tc.after
			if tc.change == "" {
				want = tc.initial
			}
			assertState(want)
			if tc.event {
				select {
				case ev := <-events:
					require.Equal(t, "ticket_updated", ev.Type)
					require.Equal(t, id, ev.Ticket.ID)
					require.Equal(t, want, ev.Ticket.MergeState)
				default:
					t.Fatal("missing ticket_updated")
				}
			}
			d.refreshMergeStates(t.Context())
			require.Empty(t, events)
		})
	}
}

func TestRefreshMergeStatesViaEpic(t *testing.T) {
	for _, tc := range []struct {
		name, target                               string
		includesChild, editSquash, viaEpic, rewind bool
	}{
		{name: "squash then rewind epic", target: "main", includesChild: true, viaEpic: true, rewind: true},
		{name: "squash to epic delivery base", target: "release", includesChild: true, viaEpic: true},
		{name: "child not in epic", target: "main"},
		{name: "epic title alone", target: "main", includesChild: true, editSquash: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			const id, parent = "tst-merge", "tst-epic"
			h := mergeStateFixture(t, "done", "kaban/work")
			child := h.epicChildMD(id, "done", parent, "2026-01-01T00:00:00Z")
			h.writeTicket(id+".md", strings.Replace(child, "---\n# ", "branch: kaban/work\nbase_branch: main\n---\n# ", 1))
			epic := h.agentEpicMD(parent, "human_review", id)
			h.writeTicket(parent+".md", strings.Replace(epic, "---\n# ", "branch: kaban/epic\nbase_branch: "+tc.target+"\n---\n# ", 1))
			if tc.target != "main" {
				mustGit(t, h.repoDir, "branch", tc.target)
			}
			mustGit(t, h.repoDir, "switch", "-c", "kaban/epic")
			require.NoError(t, os.WriteFile(filepath.Join(h.repoDir, "epic.txt"), []byte("epic work\n"), 0o600))
			mustGit(t, h.repoDir, "add", "epic.txt")
			mustGit(t, h.repoDir, "commit", "-m", "epic work")
			if tc.includesChild {
				mustGit(t, h.repoDir, "merge", "--no-ff", "-m", "Integrate child", "kaban/work")
			}
			mustGit(t, h.repoDir, "switch", tc.target)
			d := h.newDaemon(h.cfg)
			require.NoError(t, d.initialScan(h.tasksDir))
			assertState := func(state, target string, viaEpic bool) {
				t.Helper()
				info, err := d.GetTicket(id)
				require.NoError(t, err)
				require.Equal(t, state, info.MergeState)
				require.Equal(t, target, info.MergeTarget)
				require.Equal(t, viaEpic, info.MergeViaEpic)
			}
			d.refreshMergeStates(t.Context())
			assertState("unmerged", "main", false)
			events, unsubscribe := d.Subscribe()
			defer unsubscribe()

			mustGit(t, h.repoDir, "merge", "--squash", "kaban/epic")
			title := "Deliver epic work"
			if tc.editSquash {
				require.NoError(t, os.WriteFile(filepath.Join(h.repoDir, "epic.txt"), []byte("edited at merge\n"), 0o600))
				mustGit(t, h.repoDir, "add", "epic.txt")
				title = "Integrate child"
			}
			mustGit(t, h.repoDir, "commit", "-m", title)
			d.refreshMergeStates(t.Context())
			if tc.viaEpic {
				assertState("merged", tc.target, true)
				select {
				case ev := <-events:
					require.Equal(t, "ticket_updated", ev.Type)
					require.Equal(t, id, ev.Ticket.ID)
					require.True(t, ev.Ticket.MergeViaEpic)
				default:
					t.Fatal("missing ticket_updated")
				}
			} else {
				assertState("unmerged", "main", false)
			}
			if tc.rewind {
				mustGit(t, h.repoDir, "branch", "-f", "kaban/epic", "HEAD^")
				d.refreshMergeStates(t.Context())
				assertState("unmerged", "main", false)
			}
		})
	}
}

func TestRefreshMergeStatesAfterDeepening(t *testing.T) {
	h := mergeStateFixture(t, "done", "kaban/work")
	mustGit(t, h.repoDir, "merge", "--ff-only", "kaban/work")
	mustGit(t, h.repoDir, "commit", "--allow-empty", "-m", "next main commit")
	repo := filepath.Join(t.TempDir(), "shallow")
	mustGit(t, h.repoDir, "clone", "--depth=1", "--no-single-branch", "file://"+h.repoDir, repo)
	mustGit(t, repo, "branch", "kaban/work", "origin/kaban/work")
	d := h.newDaemon(h.cfg)
	require.NoError(t, d.initialScan(h.tasksDir))
	const id = "tst-merge"
	d.tickets[id].ticket.Path = repo
	assertState := func(want string) {
		t.Helper()
		d.refreshMergeStates(t.Context())
		info, err := d.GetTicket(id)
		require.NoError(t, err)
		require.Equal(t, want, info.MergeState)
	}
	assertState("")
	refs, err := runGit(repo, "show-ref")
	require.NoError(t, err)
	mustGit(t, repo, "fetch", "--deepen=1", "origin")
	after, err := runGit(repo, "show-ref")
	require.NoError(t, err)
	require.Equal(t, refs, after)
	shallow, err := runGit(repo, "rev-parse", "--is-shallow-repository")
	require.NoError(t, err)
	require.Equal(t, "true", strings.TrimSpace(shallow))
	assertState("merged")
}
