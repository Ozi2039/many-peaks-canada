import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { setNumberLocale } from '../format';
import type { Language } from './types';
import { DICTIONARIES } from './dictionaries';
import { EN } from './en';
import { readLanguage, saveLanguage } from './storage';

interface I18nValue {
  lang: Language;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => {
    const initial = readLanguage();
    setNumberLocale(initial);
    return initial;
  });

  useEffect(() => {
    setNumberLocale(lang);
    document.documentElement.lang = lang === 'fr' ? 'fr' : 'en';
    saveLanguage(lang);
  }, [lang]);

  const applyLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('lang')) {
        url.searchParams.set('lang', next);
        window.history.replaceState(null, '', url.toString());
      }
    } catch {
      /* History may be blocked in some embeds. */
    }
  }, []);
  const setLang = useCallback((next: Language) => applyLang(next), [applyLang]);
  const toggleLang = useCallback(
    () => setLangState((current) => {
      const next: Language = current === 'en' ? 'fr' : 'en';
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('lang')) {
          url.searchParams.set('lang', next);
          window.history.replaceState(null, '', url.toString());
        }
      } catch {
        /* History may be blocked in some embeds. */
      }
      return next;
    }),
    [],
  );
  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      let text = DICTIONARIES[lang][key] ?? EN[key] ?? key;
      if (vars) {
        for (const [name, value] of Object.entries(vars)) {
          text = text.replaceAll(`{${name}}`, String(value));
        }
      }
      return text;
    },
    [lang],
  );

  const value = useMemo(() => ({ lang, setLang, toggleLang, t }), [lang, setLang, toggleLang, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside I18nProvider');
  return value;
}
