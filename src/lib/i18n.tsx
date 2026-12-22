/**
 * Public translation entry.
 * Dictionaries live in ./i18n/en.ts and ./i18n/fr.ts, label helpers in
 * ./i18n/labels.ts, and storage in ./i18n/storage.ts.
 */
export type { Language } from './i18n/types';
export { readLanguage, saveLanguage } from './i18n/storage';
export { I18nProvider, useI18n } from './i18n/provider';
export {
  activityLabel,
  accessValueLabel,
  climbingGradeLabel,
  difficultyLabel,
  kindLabel,
  levelLabel,
  networkLabel,
  qualityLabel,
  styleLabel,
  surfaceLabel,
} from './i18n/labels';
