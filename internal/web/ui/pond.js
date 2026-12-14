// Sidebar pond gauge and the "from mynotes" recent-files list. Keys are
// pond* / mynotes*; ui/notes.js already owns the note* prefix.

export function kontoraPond() {
  return {
    mynotesList: [],
    _mynotesLoaded: false,

    // Worker slots from config; the epic supervisor pool is separate.
    pondSlots() {
      const slots = this.configCache?.settings?.max_concurrent_agents || 0;
      // Config lowered while agents run: show all filled, clamp outline at zero.
      return Math.max(slots, this.pondOut());
    },

    pondOut() {
      return this.runningAgents || 0;
    },

    // One entry per duckling, filled first.
    pondDucks() {
      const out = this.pondOut();
      return Array.from({ length: this.pondSlots() }, (_, i) => i < out);
    },

    pondRunningIds() {
      return this.tickets.filter(t => t.status === 'in_progress').map(t => t.id);
    },

    pondSummary() {
      const out = this.pondOut();
      return out + ' of ' + this.pondSlots() + ' out';
    },

    pondCaption() {
      const out = this.pondOut();
      const napping = Math.max(0, this.pondSlots() - out);
      if (!out) return 'all ducklings napping';
      const ids = this.pondRunningIds();
      const where = ids.length ? ' on ' + ids.join(', ') : '';
      return out + ' out' + where + (napping ? ' · ' + napping + ' napping' : '');
    },

    mynotesFetch() {
      if (this._mynotesLoaded) return Promise.resolve();
      this._mynotesLoaded = true;
      return fetch('/api/notes/recent')
        .then(res => (res.ok ? res.json() : []))
        .then(rows => { if (!this._appDestroyed) this.mynotesList = Array.isArray(rows) ? rows : []; })
        .catch(() => {});
    },

    // Refetch on the next sidebar open, e.g. after notes_dirs changed.
    mynotesInvalidate() {
      this._mynotesLoaded = false;
    },

    // "wasm-roadmap/" for a nested note, '' at the top level.
    mynotesFolder(note) {
      const cut = (note.path || '').lastIndexOf('/');
      return cut < 0 ? '' : note.path.slice(0, cut + 1);
    },

    mynotesAge(note) {
      return this.timeAgo(note.modified);
    },
  };
}
