function themeMediaQuery() {
  return typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
}
// The light side of every preference renders as the notebook palette. The
// stored preference stays system|light|dark; only the applied palette differs.
function resolveTheme(preference, query = themeMediaQuery()) {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'notebook';
  return (query?.matches ?? true) ? 'dark' : 'notebook';
}
function applyTheme(palette) {
  document.documentElement.dataset.theme = palette;
  document.documentElement.style.colorScheme = palette === 'notebook' ? 'light' : palette;
}
// Read from the current URL only, so an unhinted page in the same tab is standalone again.
if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('ui') === 'bb') {
  document.documentElement.dataset.ui = 'bb';
}
// The bb layout follows the device theme, not the saved one.
applyTheme(resolveTheme(document.documentElement.dataset.ui === 'bb' ? 'system' : document.documentElement.dataset.themePreference));
