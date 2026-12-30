import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../ui/diagrams.js', import.meta.url), 'utf8');
const purifier = readFileSync(new URL('../static/vendor/dompurify@3.5.1/purify.min.js', import.meta.url), 'utf8');
const libraryPath = /'(\/vendor\/mermaid@[^']+)'/.exec(source)[1];
const library = readFileSync(new URL('../static' + libraryPath, import.meta.url), 'utf8');
const moduleURL = code => 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
const flowchart = `flowchart TD
    api["api.cc<br/>45 exports"]
    subgraph engine["Engine internals"]
        ctx["ClientContext / ClientConfig"]
    end
    api --> ctx`;
const drawnText = svg => svg.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
let loads = 0;

// These tests run the vendored library. It measures text without a canvas
// here, so sizes differ from a browser.
async function harness(t) {
  const replaceGlobal = (key, value) => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => { if (previous) Object.defineProperty(globalThis, key, previous); else delete globalThis[key]; });
  };
  const page = [], sanitized = [], warnings = [];
  const root = { dataset: { theme: 'dark' } };
  let channels = '20,30,40';
  const createElement = () => {
    const el = { className: '', innerHTML: '', isConnected: true };
    el.classList = { contains: name => el.className === name };
    el.replaceWith = next => { page[page.indexOf(el)] = next; el.isConnected = false; };
    return el;
  };
  replaceGlobal('getComputedStyle', () => ({ getPropertyValue: name => name === '--font-body' ? "'DM Sans',sans-serif" : channels }));
  replaceGlobal('document', { documentElement: root, createElement,
    querySelectorAll: selector => page.filter(el => '.' + el.className === selector) });
  replaceGlobal('DOMPurify', { sanitize(svg, options) { sanitized.push({ svg, options }); return svg; } });
  t.mock.method(console, 'warn', (...args) => { warnings.push(args); });
  // A data URL evaluates the library as a module, as the browser does. A page
  // keeps its first copy, so the tests share one.
  const fresh = source.replace(libraryPath, moduleURL(library)) + '\n//' + ++loads;
  const { drawDiagrams, redrawDiagrams } = await import(moduleURL(fresh));
  const settled = async done => {
    for (let i = 0; i < 200 && !done(); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.ok(done(), 'the diagrams did not settle');
  };
  return { page, sanitized, warnings, redrawDiagrams, settled,
    draw(...texts) {
      for (const text of texts) page.push(Object.assign(createElement(), { fence: text }));
      drawDiagrams({ querySelectorAll: () => page.filter(el => el.fence).map(el => ({ textContent: el.fence, parentElement: el })) },
        '```mermaid');
    },
    setTheme(name, value) { root.dataset.theme = name; channels = value; } };
}

test('a mermaid fence becomes a sanitized drawing of its source', async t => {
  const h = await harness(t);
  h.draw(flowchart, flowchart);
  await h.settled(() => h.page.every(el => el.innerHTML));
  assert.deepEqual(h.warnings, []);
  assert.equal(h.page.length, 2, 'one element replaces each block');
  for (const el of h.page) {
    assert.equal(el.className, 'ticket-diagram');
    assert.match(el.innerHTML, /^<svg[\s>]/);
    assert.match(drawnText(el.innerHTML), /45 exports/);
    assert.match(drawnText(el.innerHTML), /ClientContext \/ ClientConfig/);
  }
  const [first, second] = h.page.map(el => [...el.innerHTML.matchAll(/ id="([^"]+)"/g)].map(match => match[1]));
  assert.ok(first.length > 0);
  assert.deepEqual(first.filter(id => second.includes(id)), [], 'two copies on a page share no ids');
  assert.ok(h.sanitized.length > 0 && h.sanitized.every(call => call.options.USE_PROFILES.svg));
});

test('a fence that cannot be drawn keeps its source', async t => {
  const h = await harness(t);
  h.draw('flowchart TD\n  a --> --> b[');
  const [pre] = h.page;
  await h.settled(() => h.warnings.length);
  assert.equal(h.page[0], pre);
  assert.ok(globalThis.mermaid, 'the library loaded, so the source is at fault');
  assert.equal(h.sanitized.length, 0);
});

test('a theme change redraws in the new colours', async t => {
  const h = await harness(t);
  h.draw(flowchart);
  await h.settled(() => h.page[0].innerHTML);
  const dark = h.page[0].innerHTML;
  h.setTheme('notebook', '240,230,220');
  h.redrawDiagrams();
  await h.settled(() => h.page[0].innerHTML !== dark);
  assert.match(drawnText(h.page[0].innerHTML), /45 exports/);
  assert.match(h.page[0].innerHTML, /240,\s*230,\s*220|#f0e6dc/i);
});

test('the sanitizer keeps the shapes and labels that Mermaid draws', async t => {
  const h = await harness(t);
  h.draw(flowchart, 'sequenceDiagram\n  UI->>Worker: query\n  Note over Worker: runs\n  Worker-->>UI: batches',
    'classDiagram\n  Reader <|-- FileReader\n  Reader : +read() bytes', 'stateDiagram-v2\n  [*] --> Idle\n  Idle --> Running: start');
  await h.settled(() => h.page.every(el => el.innerHTML));
  assert.deepEqual(h.warnings, []);
  // DOMPurify stores each list as one dotted string. Find the SVG ones by a member.
  const list = member => new RegExp(`["'\`]((?:[\\w:-]+\\.)*${member}(?:\\.[\\w:-]+)*)["'\`]`).exec(purifier)[1].split('.');
  const tags = new Set(list('polygon')), names = new Set([...list('text-anchor'), ...list('xml:space')]);
  const dropped = new Set();
  for (const { svg } of h.sanitized) {
    for (const [, tag, attributes] of svg.matchAll(/<([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"]*")*)/g)) {
      if (!tags.has(tag.toLowerCase())) dropped.add(`<${tag}>`);
      for (const [, name] of attributes.matchAll(/\s([\w:-]+)="/g)) {
        if (!/^(data|aria)-/.test(name) && !names.has(name.toLowerCase())) dropped.add(name);
      }
    }
  }
  assert.deepEqual([...dropped], ['role']);
});
