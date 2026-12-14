// The daily intention line under the header. Personal and per machine: one
// localStorage entry holding {date, text}, keyed by the local date, so a new
// day starts blank without any API or sync.
const INTENTION_KEY = 'kontora-intention';

function intentionToday() {
  // sv-SE formats as YYYY-MM-DD in local time.
  return new Date().toLocaleDateString('sv-SE');
}

export function kontoraIntention() {
  return {
    intentionPlaceholder: 'today I want to…',

    // Read on every render: after midnight the stored date no longer matches,
    // so the line shows the placeholder without a reload.
    intentionText() {
      try {
        const stored = JSON.parse(localStorage.getItem(INTENTION_KEY));
        return stored && stored.date === intentionToday() && typeof stored.text === 'string' ? stored.text : '';
      } catch (e) {
        return '';
      }
    },

    intentionSave(text) {
      try {
        localStorage.setItem(INTENTION_KEY, JSON.stringify({ date: intentionToday(), text: String(text ?? '') }));
      } catch (e) {
        // Private mode: the line does not persist.
      }
    },
  };
}
