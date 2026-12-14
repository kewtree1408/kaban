package web

import (
	"io/fs"
	"net/http"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/worksonmyai/kontora/internal/config"
)

// NoteFile is one row of GET /api/notes/recent: a Markdown file under a
// configured notes directory. Path is relative to the notes directory the file
// was found in.
type NoteFile struct {
	Path     string    `json:"path"`
	Name     string    `json:"name"`
	Modified time.Time `json:"modified"`
}

// RecentNotes walks the configured notes directories and returns the n most
// recently modified *.md files, newest first. Anything under ticketsDir is
// excluded; tickets are Markdown too, but the board already shows them.
// Unreadable or missing directories are skipped, not errors: the sidebar block
// is informational.
func RecentNotes(dirs []string, ticketsDir string, n int) []NoteFile {
	// Compare both the literal absolute path and the symlink-resolved one, so a
	// tickets_dir reached through a symlink inside a notes dir is still excluded.
	excluded := make(map[string]bool)
	if ticketsDir != "" {
		if abs, err := filepath.Abs(ticketsDir); err == nil {
			excluded[abs] = true
			if resolved, err := filepath.EvalSymlinks(abs); err == nil {
				excluded[resolved] = true
			}
		}
	}
	isExcluded := func(dir string) bool {
		if abs, err := filepath.Abs(dir); err == nil && excluded[abs] {
			return true
		}
		if resolved, err := filepath.EvalSymlinks(dir); err == nil && excluded[resolved] {
			return true
		}
		return false
	}

	notes := []NoteFile{}
	for _, dir := range dirs {
		root := filepath.Clean(dir)
		if root == "" || isExcluded(root) {
			continue
		}
		_ = filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
			if err != nil {
				return nil //nolint:nilerr // intentional: skip unreadable entries, keep walking siblings
			}
			name := d.Name()
			if d.IsDir() {
				if path != root && (strings.HasPrefix(name, ".") || isExcluded(path)) {
					return filepath.SkipDir
				}
				return nil
			}
			if strings.HasPrefix(name, ".") || !strings.EqualFold(filepath.Ext(name), ".md") {
				return nil
			}
			info, err := d.Info()
			if err != nil {
				return nil //nolint:nilerr // intentional: entry vanished mid-walk, skip it
			}
			rel, err := filepath.Rel(root, path)
			if err != nil {
				rel = name
			}
			notes = append(notes, NoteFile{Path: filepath.ToSlash(rel), Name: name, Modified: info.ModTime()})
			return nil
		})
	}
	sort.Slice(notes, func(i, j int) bool {
		if !notes[i].Modified.Equal(notes[j].Modified) {
			return notes[i].Modified.After(notes[j].Modified)
		}
		return notes[i].Path < notes[j].Path
	})
	if len(notes) > n {
		notes = notes[:n]
	}
	return notes
}

// handleRecentNotes serves the sidebar's "from mynotes" list. Read-only; an
// unset notes_dirs answers an empty list.
func (s *Server) handleRecentNotes(w http.ResponseWriter, _ *http.Request) {
	info := s.svc.GetConfig()
	dirs := make([]string, 0, len(info.NotesDirs))
	for _, dir := range info.NotesDirs {
		if strings.TrimSpace(dir) != "" {
			dirs = append(dirs, config.ExpandTilde(dir))
		}
	}
	writeJSON(w, http.StatusOK, RecentNotes(dirs, config.ExpandTilde(info.TicketsDir), 5))
}
