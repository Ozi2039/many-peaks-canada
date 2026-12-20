import type { Language } from './types';

const STORAGE_KEY = 'manypeaks-canada.language';

export function readLanguage(): Language {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('lang');
    if (fromUrl === 'fr' || fromUrl === 'en') return fromUrl;
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'fr' || saved === 'en') return saved;
  } catch {
    /* Storage may be blocked in private mode. */
  }
  return 'en';
}

export function saveLanguage(lang: Language) {
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* Storage may be blocked in private mode. */
  }
}
