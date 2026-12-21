import { styleSystemBars } from './native';

export type Theme = 'dark' | 'light';
const KEY = 'tayad-theme';

export function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    /* storage unavailable */
  }
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  styleSystemBars(t);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#000000' : '#f5f5f2');
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* storage unavailable */
  }
}
