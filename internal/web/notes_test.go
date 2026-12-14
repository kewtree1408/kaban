package web

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func writeNoteFile(t *testing.T, path string, age time.Duration) {
	t.Helper()
	require.NoError(t, os.MkdirAll(filepath.Dir(path), 0o755))
	require.NoError(t, os.WriteFile(path, []byte("note"), 0o644))
	stamp := time.Now().Add(-age)
	require.NoError(t, os.Chtimes(path, stamp, stamp))
}

func TestRecentNotes(t *testing.T) {
	t.Run("five newest by mtime, markdown only, dotfiles skipped", func(t *testing.T) {
		dir := t.TempDir()
		for i, name := range []string{"a.md", "b.md", "sub/c.md", "d.md", "e.md", "f.md"} {
			writeNoteFile(t, filepath.Join(dir, name), time.Duration(i)*time.Hour)
		}
		writeNoteFile(t, filepath.Join(dir, "not-a-note.txt"), 0)
		writeNoteFile(t, filepath.Join(dir, ".hidden.md"), 0)
		writeNoteFile(t, filepath.Join(dir, ".obsidian", "nested.md"), 0)

		got := RecentNotes([]string{dir}, "", 5)
		require.Len(t, got, 5)
		paths := make([]string, len(got))
		for i, n := range got {
			paths[i] = n.Path
		}
		assert.Equal(t, []string{"a.md", "b.md", "sub/c.md", "d.md", "e.md"}, paths, "f.md is the oldest and falls off")
		assert.Equal(t, "c.md", got[2].Name, "name is the base, path keeps the subfolder")
		for i := 1; i < len(got); i++ {
			assert.False(t, got[i].Modified.After(got[i-1].Modified), "newest first")
		}
	})

	t.Run("tickets_dir nested inside a notes dir is excluded", func(t *testing.T) {
		dir := t.TempDir()
		writeNoteFile(t, filepath.Join(dir, "keep.md"), time.Hour)
		writeNoteFile(t, filepath.Join(dir, "tickets", "kab-1.md"), 0)
		got := RecentNotes([]string{dir}, filepath.Join(dir, "tickets"), 5)
		require.Len(t, got, 1)
		assert.Equal(t, "keep.md", got[0].Path)
	})

	t.Run("tickets_dir reached through a symlink is still excluded", func(t *testing.T) {
		dir := t.TempDir()
		tickets := t.TempDir()
		writeNoteFile(t, filepath.Join(dir, "keep.md"), time.Hour)
		writeNoteFile(t, filepath.Join(tickets, "kab-2.md"), 0)
		require.NoError(t, os.Symlink(tickets, filepath.Join(dir, "linked-tickets")))
		got := RecentNotes([]string{dir}, tickets, 5)
		require.Len(t, got, 1)
		assert.Equal(t, "keep.md", got[0].Path)
	})

	t.Run("missing dirs are skipped without error, no dirs is empty not nil", func(t *testing.T) {
		dir := t.TempDir()
		writeNoteFile(t, filepath.Join(dir, "only.md"), 0)
		got := RecentNotes([]string{filepath.Join(dir, "does-not-exist"), dir}, "", 5)
		require.Len(t, got, 1)
		assert.Equal(t, "only.md", got[0].Path)
		assert.NotNil(t, RecentNotes(nil, "", 5))
		assert.Empty(t, RecentNotes(nil, "", 5))
	})
}

func TestHandleRecentNotes(t *testing.T) {
	t.Run("configured dirs answer rows with relative path and mtime", func(t *testing.T) {
		dir := t.TempDir()
		writeNoteFile(t, filepath.Join(dir, "week50.md"), time.Hour)
		srv := startHandlerTestServer(t, &mockService{configInfo: ConfigInfo{NotesDirs: []string{dir}}})
		res := get(t, srv, "/api/notes/recent")
		assert.Equal(t, http.StatusOK, res.statusCode)
		var rows []NoteFile
		require.NoError(t, json.Unmarshal([]byte(res.body), &rows))
		require.Len(t, rows, 1)
		assert.Equal(t, "week50.md", rows[0].Path)
		assert.False(t, rows[0].Modified.IsZero())
	})

	t.Run("absent notes_dirs answers an empty JSON list", func(t *testing.T) {
		srv := startHandlerTestServer(t, &mockService{})
		res := get(t, srv, "/api/notes/recent")
		assert.Equal(t, http.StatusOK, res.statusCode)
		assert.JSONEq(t, "[]", res.body)
	})
}
