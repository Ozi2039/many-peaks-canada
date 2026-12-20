export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'manypeaks-canada.theme';

export function readTheme(): Theme {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* Storage may be blocked in private mode. */
  }
  return 'light';
}

export function saveTheme(theme: Theme) {
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* Storage may be blocked in private mode. */
  }
}

export function applyTheme(theme: Theme) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  // Keep the phone status bar and browser chrome matched to the app surface.
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const paper = window.getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
  if (meta && paper) meta.content = paper;
}
