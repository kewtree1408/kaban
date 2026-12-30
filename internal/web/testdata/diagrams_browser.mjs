import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'playwright/test';
import { openTicket, tail, ticket } from './browser_fixture.mjs';

const id = 'kon-diagram';
const flowchart = `flowchart TD
    api["api.cc<br/>45 exports"]
    conn["Connection<br/>(web.h / web.cc)"]
    writer["Writer<br/>(ipc_writer.cc)"]
    api --> conn
    conn --> writer
    subgraph engine["Engine internals (no promise)"]
        ctx["ClientContext / ClientConfig"]
        qr["QueryResult / QueryResultStream"]
    end
    writer --> ctx
    writer --> qr`;
const sequence = `sequenceDiagram
    participant UI
    participant Worker
    UI->>Worker: query(sql)
    Note over Worker: runs kon-diagram
    Worker-->>UI: record batches`;
const hostile = `flowchart LR
    x["Hostile <img src=x onerror=alert(1)>"] --> y[Target]
    click x "javascript:alert(1)"`;
const fence = source => '```mermaid\n' + source + '\n```\n\n';
const diagrams = root => root.locator('.ticket-diagram > svg');
const sources = root => root.locator('pre > code.language-mermaid');

function board(description) {
  return { hash: '#/t/' + id, onlyRecords: true,
    records: [ticket(id, 'Diagram ticket', { description, body: description + tail })] };
}

async function capture(page, name) {
  const dir = process.env.KABAN_DIAGRAM_CAPTURE_DIR;
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: join(dir, `${process.env.KABAN_BROWSER_ENGINE}-${name}.png`) });
}

export function registerDiagramTests(test, withPage) {
  test('ticket descriptions draw mermaid fences', async t => {
    const description = '# Structure\n\nCurrent structure.\n\n' + fence(flowchart) + 'Call order.\n\n' + fence(sequence);
    await withPage(t, 1280, 'light', async page => {
      await openTicket(page, id);
      const prose = page.locator('[x-ref="bodyPreview"]:visible');
      await expect(diagrams(prose)).toHaveCount(2);
      await expect(sources(prose)).toHaveCount(0);
      // Long labels wrap into separate SVG lines, which textContent joins without a space.
      await expect(diagrams(prose).first()).toContainText(/ClientContext \/\s*ClientConfig/);
      await expect(diagrams(prose).last()).toContainText('record batches');
      await capture(page, 'desktop-light');

      const labelColor = () => diagrams(prose).first().locator('text').first().evaluate(el => getComputedStyle(el).fill);
      const light = await labelColor();
      await page.emulateMedia({ colorScheme: 'dark' });
      await expect.poll(labelColor).not.toBe(light);
      await capture(page, 'desktop-dark');

      await prose.locator('.ticket-diagram').first().click();
      const editor = page.locator('[x-ref="bodyEditor"]:visible');
      await expect(editor).toBeFocused();
      assert.equal(await editor.evaluate(el => el.value.slice(el.selectionStart).split('\n')[0]), '```mermaid');
    }, { themePreference: 'system', ...board(description) });
  });

  test('a mermaid fence that cannot be drawn keeps its source', async t => {
    const description = fence('flowchart TD\n  a --> --> b[') + fence('flowchart TD\n  ok --> fine');
    await withPage(t, 1280, 'dark', async page => {
      await openTicket(page, id);
      const prose = page.locator('[x-ref="bodyPreview"]:visible');
      await expect(diagrams(prose)).toHaveCount(1);
      await expect(sources(prose)).toHaveText(/a --> --> b\[/);
    }, board(description));
  });

  test('a mermaid diagram cannot run script or load a remote resource', async t => {
    await withPage(t, 1280, 'dark', async page => {
      await openTicket(page, id);
      const drawing = diagrams(page.locator('[x-ref="bodyPreview"]:visible'));
      await expect(drawing).toContainText('Target');
      assert.deepEqual(await drawing.evaluate(svg => [...svg.querySelectorAll('*')].flatMap(node => [
        ...(['script', 'img', 'image', 'foreignobject', 'iframe'].includes(node.localName.toLowerCase()) ? [node.localName] : []),
        ...[...node.attributes].filter(a => /^on/i.test(a.name) || /javascript:/i.test(a.value)).map(a => a.name),
      ])), []);
    }, board(fence(hostile)));
  });

  test('long phone descriptions draw mermaid fences without widening the page', async t => {
    const description = '# Structure\n\n' + fence(flowchart) + 'Context for the reader.\n\n'.repeat(600) + fence(sequence);
    await withPage(t, 390, 'dark', async page => {
      await openTicket(page, id);
      const prose = page.locator('.mobile-detail .ticket-desc:visible');
      await expect(diagrams(prose)).toHaveCount(2);
      await expect(sources(prose)).toHaveCount(0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await capture(page, 'phone-dark');
    }, board(description));
  });

  test('the New ticket preview draws mermaid fences', async t => {
    await withPage(t, 1280, 'dark', async page => {
      await page.locator('#new-body').fill(fence(flowchart));
      await page.getByRole('button', { name: 'Preview', exact: true }).filter({ visible: true }).click();
      const preview = page.getByRole('region', { name: 'Description preview' });
      await expect(diagrams(preview)).toContainText('Engine internals');
    }, { ...board('Fixture description.\n'), hash: '#/new' });
  });
}
