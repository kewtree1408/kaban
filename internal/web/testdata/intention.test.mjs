import assert from 'node:assert/strict';
import test from 'node:test';
import '../ui/index.js';

globalThis.window = { innerWidth: 1200, matchMedia: () => ({ matches: false }) };
globalThis.document = { documentElement: { dataset: {} }, getElementById: () => null };

const storage = new Map();
globalThis.localStorage = {
  getItem: key => (storage.has(key) ? storage.get(key) : null),
  setItem: (key, value) => storage.set(key, String(value)),
};

const localDate = date => date.toLocaleDateString('sv-SE');

test('an intention persists across a reload on the same day', () => {
  storage.clear();
  const app = globalThis.kontora();
  assert.equal(app.intentionText(), '');
  assert.equal(app.intentionPlaceholder, 'today I want to…');
  app.intentionSave('finish the fixture review');
  assert.equal(app.intentionText(), 'finish the fixture review');

  // A reload is a fresh component over the same storage.
  const reloaded = globalThis.kontora();
  assert.equal(reloaded.intentionText(), 'finish the fixture review');
});

test("yesterday's intention is not shown on a new day", () => {
  storage.clear();
  const yesterday = localDate(new Date(Date.now() - 86_400_000));
  storage.set('kontora-intention', JSON.stringify({ date: yesterday, text: 'old plan' }));
  const app = globalThis.kontora();
  assert.equal(app.intentionText(), '', 'stale text must not leak into the new day');
});

test('corrupt or unavailable storage falls back to an empty line without throwing', () => {
  storage.clear();
  storage.set('kontora-intention', 'not json');
  const app = globalThis.kontora();
  assert.equal(app.intentionText(), '');

  const broken = globalThis.kontora();
  const original = globalThis.localStorage;
  globalThis.localStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  try {
    assert.equal(broken.intentionText(), '');
    broken.intentionSave('x');
  } finally {
    globalThis.localStorage = original;
  }
});
