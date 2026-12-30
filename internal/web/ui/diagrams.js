const DIAGRAM = 'ticket-diagram';
// Stands in for the per-copy id, so one cached drawing can appear twice on a page.
const DRAFT_ID = 'kaban-diagram-draft';
const DRAWN_MAX = 32;

const drawn = new Map();
// Source of each block already claimed: the fenced <pre>, then the diagram that replaces it.
const sources = new WeakMap();
let library;
let copies = 0;

function loadMermaid() {
  if (!library) {
    library = import('/vendor/mermaid@13.0.0/mermaid.min.js').then(() => {
      globalThis.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true });
      return globalThis.mermaid;
    });
    void library.catch(() => { library = null; });
  }
  return library;
}

// Mermaid picks readable text for a fill the author chose, so it needs real
// colours rather than var() references.
function themeVariables() {
  const root = document.documentElement;
  const styles = getComputedStyle(root);
  const color = name => `rgb(${styles.getPropertyValue('--' + name).trim()})`;
  return {
    darkMode: root.dataset.theme === 'dark',
    fontFamily: styles.getPropertyValue('--font-body').trim(),
    fontSize: '14px',
    background: color('surface-deep'),
    primaryColor: color('surface-900'),
    primaryTextColor: color('tx-hi'),
    primaryBorderColor: color('edge-hover'),
    secondaryColor: color('surface-850'),
    tertiaryColor: color('surface-800'),
    lineColor: color('tx-3'),
    textColor: color('tx'),
    clusterBkg: color('surface-850'),
    clusterBorder: color('edge-input'),
    edgeLabelBackground: color('surface-deep'),
    noteBkgColor: color('surface-700'),
    noteTextColor: color('tx-hi'),
    noteBorderColor: color('edge-hover'),
  };
}

async function draw(el, source) {
  const theme = themeVariables();
  const key = JSON.stringify([theme, source]);
  let svg = drawn.get(key);
  if (!svg) {
    try {
      const mermaid = await loadMermaid();
      const result = await mermaid.render(DRAFT_ID, source, { config: { theme: 'base', themeVariables: theme } });
      svg = DOMPurify.sanitize(result.svg, { USE_PROFILES: { svg: true, svgFilters: true } });
    } catch (error) {
      console.warn('Mermaid diagram not drawn, showing its source:', error);
      return;
    }
    if (drawn.size >= DRAWN_MAX) drawn.delete(drawn.keys().next().value);
    drawn.set(key, svg);
    if (!el.isConnected) return;
    // The theme can change while the library loads.
    if (JSON.stringify([themeVariables(), source]) !== key) return draw(el, source);
  }
  let diagram = el;
  if (!el.classList.contains(DIAGRAM)) {
    // One element for one: the editor maps each top-level block to its source.
    diagram = document.createElement('div');
    diagram.className = DIAGRAM;
    sources.set(diagram, source);
    el.replaceWith(diagram);
  }
  diagram.innerHTML = svg.replaceAll(DRAFT_ID, 'kaban-diagram-' + ++copies);
}

// Replaces the mermaid fences in rendered markdown with their diagrams. A
// fence that cannot be drawn keeps showing its source.
export function drawDiagrams(root, md) {
  if (!md?.includes('mermaid')) return;
  for (const code of root.querySelectorAll('pre > code.language-mermaid')) {
    const pre = code.parentElement;
    if (sources.has(pre)) continue;
    sources.set(pre, code.textContent);
    void draw(pre, code.textContent);
  }
}

export function redrawDiagrams() {
  if (!library) return;
  for (const el of document.querySelectorAll('.' + DIAGRAM)) void draw(el, sources.get(el));
}
