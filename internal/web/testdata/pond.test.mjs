import assert from 'node:assert/strict';
import test from 'node:test';
import '../ui/index.js';

globalThis.window = { innerWidth: 1200, matchMedia: () => ({ matches: false }) };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.document = { documentElement: { dataset: {} }, getElementById: () => null };

function pondApp({ slots = 3, running = 0, tickets = [] } = {}) {
  const app = globalThis.kontora();
  app.configCache = { settings: { max_concurrent_agents: slots } };
  app.runningAgents = running;
  app.tickets = tickets;
  return app;
}

test('one filled and two outline ducklings with the running ticket id in the caption', () => {
  const app = pondApp({ slots: 3, running: 1, tickets: [
    { id: 'duc-ca0b', status: 'in_progress' },
    { id: 'duc-xl4f', status: 'open' },
  ] });
  assert.deepEqual(app.pondDucks(), [true, false, false]);
  assert.equal(app.pondSummary(), '1 of 3 out');
  assert.equal(app.pondCaption(), '1 out on duc-ca0b · 2 napping');
});

test('zero running shows all outline ducklings and the napping copy', () => {
  const app = pondApp({ slots: 3 });
  assert.deepEqual(app.pondDucks(), [false, false, false]);
  assert.equal(app.pondCaption(), 'all ducklings napping');
});

test('more running than slots clamps outline at zero instead of a negative count', () => {
  const app = pondApp({ slots: 2, running: 3, tickets: [
    { id: 'a', status: 'in_progress' }, { id: 'b', status: 'in_progress' }, { id: 'c', status: 'in_progress' },
  ] });
  assert.deepEqual(app.pondDucks(), [true, true, true]);
  assert.equal(app.pondCaption(), '3 out on a, b, c');
});

test('no configured slots hides the pond', () => {
  const app = pondApp({ slots: 0 });
  app.configCache = null;
  assert.equal(app.pondSlots(), 0);
});

test('the mynotes block model hides itself on an empty list and fetches once', async () => {
  const app = pondApp();
  const calls = [];
  globalThis.fetch = async url => {
    calls.push(url);
    return { ok: true, json: async () => [{ path: 'wasm-roadmap/c-api.md', name: 'c-api.md', modified: new Date().toISOString() }] };
  };
  try {
    assert.equal(app.mynotesList.length, 0, 'empty before the fetch: the block is hidden');
    await app.mynotesFetch();
    await app.mynotesFetch();
    assert.deepEqual(calls, ['/api/notes/recent'], 'the list is fetched once per sidebar open');
    assert.equal(app.mynotesList.length, 1);
    assert.equal(app.mynotesFolder(app.mynotesList[0]), 'wasm-roadmap/');
    app.mynotesInvalidate();
    await app.mynotesFetch();
    assert.equal(calls.length, 2, 'invalidation allows a refetch');
  } finally {
    delete globalThis.fetch;
  }
});
