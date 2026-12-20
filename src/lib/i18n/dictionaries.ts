import type { Language } from './types';
import { EN } from './en';
import { FR } from './fr';

/** Translation dictionaries by language. EN is also the fallback in the provider. */
export const DICTIONARIES: Record<Language, Record<string, string>> = { en: EN, fr: FR };
