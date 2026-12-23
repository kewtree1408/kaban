package assistant

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/kewtree1408/kaban/internal/config"
)

func TestClassifyShell(t *testing.T) {
	tests := []struct {
		name, command string
		want          Decision
	}{
		{"single quotes", `'kaban' 'delete' kon-1 -f`, DecisionDelete},
		{"double quotes", `"kaban" "delete" kon-1 -f`, DecisionDelete},
		{"joined quotes", `ka'ba'"n" de'le'"te" kon-1 -f`, DecisionDelete},
		{"escaped letters", `ka\ban de\lete kon-1 -f`, DecisionDelete},
		{"line continuation", "ka\\\nban de\\\nlete kon-1 -f", DecisionDelete},
		{"quoted absolute path", `"/usr/local/bin/kaban" delete kon-1 -f`, DecisionUnknown},
		{"worktree build path", `./kaban ls`, DecisionUnknown},
		{"quoted read", `'kaban' "view" 'kon-1'`, DecisionRead},
		{"plugin discovery", `kaban plugin catalog --ticket kon-1`, DecisionRead},
		{"plugin inventory", `kaban plugin installed --plugins-dir /store --json`, DecisionRead},
		{"plugin dependencies", `kaban plugin dependencies ci --config local.yaml`, DecisionRead},
		{"plugin app help", `kaban plugin app --help`, DecisionRead},
		{"plugin removal", `kaban plugin uninstall abc --apply --exclusive`, DecisionUnknown},
		{"plugin status", `kaban plugin list`, DecisionRead},
		{"plugin diagnostics", `kaban plugin inspect`, DecisionRead},
		{"plugin history", `kaban plugin history forge --limit 5`, DecisionRead},
		{"plugin failures", `kaban plugin failures --cursor ABCDEFGHIJKLMNOPQRSTUVWXYZ`, DecisionRead},
		{"plugin trace", `kaban plugin trace ABCDEFGHIJKLMNOPQRSTUVWXYZ`, DecisionRead},
		{"plugin wait explanation", `kaban plugin explain --ticket kon-1`, DecisionRead},
		{"plugin permissions", `kaban plugin permissions ci`, DecisionRead},
		{"plugin logs", `kaban plugin logs ci`, DecisionRead},
		{"plugin test", `kaban plugin test ./ci checks.json`, DecisionUnknown},
		{"plugin recovery", `kaban plugin request req-1`, DecisionRead},
		{"plugin delivery inspection", `kaban plugin deliveries`, DecisionRead},
		{"plugin redelivery", `kaban plugin redeliver ci/index evt-1`, DecisionWrite},
		{"plugin redelivery help", `kaban plugin redeliver --help`, DecisionRead},
		{"plugin resolution help", `kaban plugin resolve-delivery --help`, DecisionRead},
		{"plugin command help", `kaban plugin run -h`, DecisionRead},
		{"plugin command", `kaban plugin run ci/check --ticket kon-1 --args '{"force":true}' --confirm`, DecisionWrite},
		{"plugin command chain", `kaban plugin catalog && kaban plugin run ci/check`, DecisionWrite},
		{"plugin call", `kaban plugin call local.lua action`, DecisionUnknown},
		{"plugin dynamic verb", `kaban plugin "$verb" ci/check`, DecisionUnknown},
		{"interactive board", `kaban ls --tui`, DecisionUnknown},
		{"interactive board short form", `kaban ls -tui=true`, DecisionUnknown},
		{"quoted write", `'kaban' "note" kon-1 'hello; | && > $(x)'`, DecisionWrite},
		{"double quoted literal dollar", `kaban note kon-1 "\$(not executed)"`, DecisionWrite},
		{"double quotes preserve ordinary escapes", `kaban "de\lete" kon-1`, DecisionUnknown},
		{"ANSI quoting is unsupported", `$'kaban' $'delete' kon-1`, DecisionUnknown},
		{"locale quoting is unsupported", `$"kaban" ls`, DecisionUnknown},
		{"output", `kaban ls > out`, DecisionWrite},
		{"append", `kaban ls >> out`, DecisionWrite},
		{"clobber", `kaban ls >| out`, DecisionWrite},
		{"stderr", `kaban ls 2> out`, DecisionWrite},
		{"both outputs", `kaban ls &> out`, DecisionWrite},
		{"append both outputs", `kaban ls &>> out`, DecisionWrite},
		{"stderr merged into stdout", `kaban ls 2>&1`, DecisionRead},
		{"discard stderr", `kaban ls 2>/dev/null`, DecisionRead},
		{"discard stdout", `kaban ls > '/dev/null'`, DecisionRead},
		{"merge stderr with file output", `kaban ls > out 2>&1`, DecisionWrite},
		{"input", `kaban view kon-1 < input`, DecisionRead},
		{"read write redirect", `kaban ls <> out`, DecisionWrite},
		{"input write command", `kaban note kon-1 < input`, DecisionWrite},
		{"redirect only", `> out`, DecisionWrite},
		{"quoted redirect path", `kaban ls > 'out $(literal)'`, DecisionWrite},
		{"dynamic redirect path", `kaban ls > "$out"`, DecisionUnknown},
		{"allocated descriptor", `kaban ls {fd}>out`, DecisionUnknown},
		{"delete output", `kaban delete kon-1 -f > out`, DecisionDelete},
		{"delete append", `kaban delete kon-1 -f >> out`, DecisionDelete},
		{"delete input", `kaban delete kon-1 -f < input`, DecisionDelete},
		{"delete dynamic target", `kaban delete "$id" -f > "$out"`, DecisionDelete},
		{"redirect before delete", `> out kaban delete kon-1 -f`, DecisionDelete},
		{"delete descriptor duplication", `kaban delete kon-1 -f 2>&1`, DecisionDelete},
		{"pipeline", `kaban ls | kaban stats`, DecisionRead},
		{"pipeline delete", `kaban ls | kaban delete kon-1 -f | kaban note kon-2`, DecisionDelete},
		{"and list", `kaban ls && kaban delete kon-1 -f && kaban note kon-2 hi`, DecisionDelete},
		{"or list", `kaban ls || kaban delete kon-1 -f`, DecisionDelete},
		{"background", `kaban ls & kaban delete kon-1 -f`, DecisionDelete},
		{"newline", "kaban ls\nkaban delete kon-1 -f", DecisionDelete},
		{"block", `{ kaban delete kon-1 -f; } > out`, DecisionDelete},
		{"subshell", `(kaban delete kon-1 -f) > out`, DecisionDelete},
		{"comment is not executed", "kaban ls # kaban delete kon-1 -f", DecisionRead},
		{"comment ends at newline", "kaban version # comment\nkaban delete kon-1 -f", DecisionDelete},
		{"comment backslash newline", "kaban version # \\\nkaban delete kon-1 -f", DecisionUnknown},
		{"comment backslash newline before write", "kaban version # \\\nkaban note kon-1 hello", DecisionUnknown},
		{"comment ends with two backslashes", "kaban version # \\\\\nkaban delete kon-1 -f", DecisionDelete},
		{"comment in command substitution", "kaban version $(kaban version # \\\nkaban delete kon-1 -f\n)", DecisionUnknown},
		{"known deletion beats ambiguous comment", "kaban delete kon-1 -f; kaban version # \\\nkaban ls", DecisionDelete},
		{"carriage return before comment marker", "kaban version \r#; kaban delete kon-1 -f", DecisionUnknown},
		{"backslash CRLF", "kaban version \\\r\nkaban delete kon-1 -f", DecisionUnknown},
		{"CRLF between commands", "kaban version\r\nkaban delete kon-1 -f", DecisionDelete},
		{"carriage return in read argument", "kaban view 'kon-1\r'", DecisionUnknown},
		{"quoted hash and line continuation", "kaban view '#' \\\nkon-1", DecisionRead},
		{"quoted comment-like text", "kaban note kon-1 '# \\\ntext'", DecisionWrite},
		{"wrapper", `env kaban delete kon-1 -f`, DecisionUnknown},
		{"interpreter", `sh -c 'kaban delete kon-1 -f'`, DecisionUnknown},
		{"dynamic executable", `"$bin" delete kon-1 -f`, DecisionUnknown},
		{"dynamic verb", `kaban "$verb" kon-1 -f`, DecisionUnknown},
		{"dynamic argument", `kaban note kon-1 "$text"`, DecisionUnknown},
		{"glob", `kaban view kon-*`, DecisionUnknown},
		{"brace expansion", `kaban {view,delete} kon-1`, DecisionUnknown},
		{"tilde expansion", `kaban note kon-1 ~`, DecisionUnknown},
		{"assignment", `PATH=/tmp kaban ls`, DecisionUnknown},
		{"delete assignment", `X=1 kaban delete kon-1 -f`, DecisionDelete},
		{"substitution", `kaban view "$(kaban ls)"`, DecisionUnknown},
		{"nested deletion", `kaban view "$(kaban delete kon-1 -f)"`, DecisionDelete},
		{"backtick deletion", "kaban view `kaban delete kon-1 -f`", DecisionDelete},
		{"process substitution deletion", `kaban ls > >(kaban delete kon-1 -f)`, DecisionDelete},
		{"input process substitution", `kaban ls < <(kaban delete kon-1 -f)`, DecisionDelete},
		{"unknown executable substitution", `kaban note kon-1 "$(rm file)"`, DecisionUnknown},
		{"arithmetic", `kaban note kon-1 "$((x++))"`, DecisionUnknown},
		{"conditional", `if kaban ls; then kaban stats; fi`, DecisionUnknown},
		{"conditional deletion", `if kaban ls; then kaban delete kon-1 -f; fi`, DecisionDelete},
		{"unknown beats write", `kaban note kon-1 hi; mystery`, DecisionUnknown},
		{"delete beats unknown", `mystery; kaban delete kon-1 -f > out`, DecisionDelete},
		{"parse error", `kaban ls &&`, DecisionUnknown},
		{"unterminated quote", `kaban "delete`, DecisionUnknown},
		{"comment only", `# kaban delete kon-1 -f`, DecisionUnknown},
		{"delete help remains conservative", `kaban delete -h`, DecisionDelete},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			assert.Equal(t, tt.want, Classify("Bash", cmd(tt.command)))
		})
	}
}

func TestPluginResolutionAndMaintenanceRequireApproval(t *testing.T) {
	const resolve = `kaban plugin resolve-delivery ci/index evt-1 --identity old-v1 --confirm`
	for _, command := range []string{
		resolve,
		`kaban plugin uninstall abc --apply --exclusive --backup archive --config cfg --plugins-dir /store`,
		`kaban plugin disable ci --apply --config cfg`,
		`kaban plugin app ci --config cfg --prefix ci --project repo --agent worker`,
		`kaban plugin app ci --config cfg --prefix ci --project repo --agent worker --automations --apply=abc`,
		`kaban plugin deliveries && ` + resolve,
		`kaban plugin 'resolve-delivery' ci/index evt-1 --identity=old-v1 --confirm > out`,
		resolve + `; kaban plugin redeliver ci/index evt-2`,
	} {
		t.Run(command, func(t *testing.T) {
			decision := Classify("Bash", cmd(command))
			assert.Equal(t, VerdictPark, Resolve(config.AutonomyAuto, decision))
			assert.Equal(t, VerdictPark, Resolve(config.AutonomyAsk, decision))
			assert.Equal(t, VerdictDeny, Resolve(config.AutonomyRead, decision))
		})
	}
}

func TestBugHuntAssistantUsesDaemonConnection(t *testing.T) {
	for _, tc := range []struct {
		command string
		want    Decision
	}{
		{`kaban view kon-1 --notes`, DecisionRead},
		{`kaban note kon-1 < note.md`, DecisionWrite},
		{`kaban ls --url http://localhost:8080`, DecisionConnectionOverride},
		{`kaban config get max_concurrent_agents -url=http://localhost:8080`, DecisionConnectionOverride},
		{`kaban view kon-1 --token ''`, DecisionConnectionOverride},
		{`kaban ls -token=`, DecisionConnectionOverride},
		{`kaban plugin catalog --url=http://localhost:8080`, DecisionConnectionOverride},
		{`kaban plugin request req-1 -token=other`, DecisionConnectionOverride},
		{`kaban plugin deliveries --url=http://localhost:9000`, DecisionConnectionOverride},
		{`kaban plugin explain --ticket kon-1 --token=other`, DecisionConnectionOverride},
		{`kaban plugin redeliver ci/index evt-1 --token other`, DecisionConnectionOverride},
		{`kaban plugin resolve-delivery ci/index evt-1 --identity old --confirm --token other`, DecisionConnectionOverride},
		{`kaban plugin run ci/check --url="$other"`, DecisionConnectionOverride},
		{`kaban ls --tui --token other`, DecisionConnectionOverride},
	} {
		t.Run(tc.command, func(t *testing.T) {
			assert.Equal(t, tc.want, Classify("Bash", cmd(tc.command)))
		})
	}
}

func TestShellCommandBoundaries(t *testing.T) {
	tests := []struct {
		name, command string
		wantCalls     string
	}{
		{"comment backslash newline", "kaban version # \\\nkaban delete kon-1 -f", "version\ndelete\n"},
		{"carriage return before comment marker", "kaban version \r#; kaban delete kon-1 -f", "version\ndelete\n"},
		{"backslash CRLF", "kaban version \\\r\nkaban delete kon-1 -f", "version\ndelete\n"},
		{"comment ends with two backslashes", "kaban version # \\\\\nkaban delete kon-1 -f", "version\ndelete\n"},
		{"ordinary continuation", "kaban version \\\nkaban delete kon-1 -f", "version\n"},
		{"ordinary comment", "kaban version # kaban delete kon-1 -f", "version\n"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
			defer cancel()
			// The function shadows the real CLI; only these fixed fixtures reach Bash.
			probe := exec.CommandContext(ctx, "bash", "--noprofile", "--norc", "-c", "kaban() { printf '%s\\n' \"$1\"; };\n"+tt.command)
			probe.Env = []string{"PATH=/usr/bin:/bin", "LC_ALL=C"}
			probe.Dir = t.TempDir()
			output, err := probe.CombinedOutput()
			require.NoError(t, err, "%s", output)
			require.Equal(t, tt.wantCalls, string(output))
			decision := Classify("Bash", cmd(tt.command))
			if strings.Contains(tt.wantCalls, "delete\n") {
				assert.Equal(t, VerdictPark, Resolve(config.AutonomyAuto, decision))
				assert.Equal(t, VerdictPark, Resolve(config.AutonomyAsk, decision))
				assert.Equal(t, VerdictDeny, Resolve(config.AutonomyRead, decision))
			} else {
				assert.Equal(t, DecisionRead, decision)
			}
		})
	}
}

func TestClassificationDoesNotExecute(t *testing.T) {
	marker := filepath.Join(t.TempDir(), "executed")
	for _, command := range []string{
		`kaban view "$(touch ` + marker + `)"`,
		"kaban view `touch " + marker + "`",
		`kaban view <(touch ` + marker + `)`,
		`kaban ls > >(touch ` + marker + `)`,
	} {
		t.Run(command, func(t *testing.T) {
			assert.Equal(t, DecisionUnknown, Classify("Bash", cmd(command)))
			_, err := os.Stat(marker)
			require.ErrorIs(t, err, os.ErrNotExist)
		})
	}
}

func FuzzClassifyShell(f *testing.F) {
	for _, seed := range []string{"kaban ls", "kaban delete kon-1 -f > out", `"kaban" 'delete' kon-1`, "$(touch marker)", "", "\x00", "&&", "kaban version # \\\nkaban delete kon-1 -f", "kaban version \r#; kaban delete kon-1 -f", "kaban version \\\r\nkaban delete kon-1 -f"} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, command string) {
		decision := Classify("Bash", cmd(command))
		require.Contains(t, []Decision{DecisionRead, DecisionWrite, DecisionDelete, DecisionUnknown, DecisionConnectionOverride}, decision)
		if strings.ContainsRune(command, '\r') {
			assert.Contains(t, []Decision{DecisionDelete, DecisionUnknown, DecisionConnectionOverride}, decision)
		}
		if decision == DecisionDelete || decision == DecisionUnknown {
			assert.Equal(t, VerdictPark, Resolve(config.AutonomyAuto, decision))
		}
	})
}

func FuzzQuotedDeletion(f *testing.F) {
	for _, seed := range []string{"kon-1", "hello world", "'", "$(mystery)", "> out", "\n", "\x8c", "\x00"} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, argument string) {
		quoted := "'" + strings.ReplaceAll(argument, "'", "'\\''") + "'"
		for _, command := range []string{
			`"kaban" 'delete' ` + quoted + " -f > out",
			`ka'ban' de"lete" ` + quoted + " -f 2>&1 | kaban ls",
		} {
			decision := Classify("Bash", cmd(command))
			if connectionFlag(argument, true) {
				assert.Equal(t, VerdictDeny, Resolve(config.AutonomyAuto, decision))
				continue
			}
			assert.Equal(t, VerdictPark, Resolve(config.AutonomyAuto, decision))
			if utf8.ValidString(argument) && !strings.ContainsRune(argument, 0) {
				assert.Equal(t, DecisionDelete, decision)
			}
		}
	})
}
