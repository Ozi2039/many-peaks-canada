import { Moon, Sun, X } from 'lucide-react';
import type { Theme } from '../../lib/theme';
import { useI18n } from '../../lib/i18n';
import { BrandMark } from '../BrandMark';

interface SidebarHeaderProps {
  theme: Theme;
  onToggleTheme: () => void;
  onCloseMobile: () => void;
}

export function SidebarHeader({ theme, onToggleTheme, onCloseMobile }: SidebarHeaderProps) {
  const { t, lang, toggleLang } = useI18n();

  return (
    <header className="brand-row">
      <div className="brand-id">
        <BrandMark size={32} />
        <div className="brand-copy">
          <span className="brand-name">Many Peaks</span>
          <span className="brand-sub">Canada</span>
        </div>
      </div>
      <div className="brand-actions">
        <button
          type="button"
          className="lang-toggle"
          onClick={toggleLang}
          aria-label={t('lang.switchTitle')}
          title={t('lang.switchTitle')}
        >
          {lang === 'en' ? 'FR' : 'EN'}
        </button>
        <button
          type="button"
          className="theme-toggle"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? t('theme.toLight') : t('theme.toDark')}
          title={theme === 'dark' ? t('theme.toLight') : t('theme.toDark')}
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        <button type="button" className="icon-close sidebar-close" onClick={onCloseMobile} aria-label={t('sidebar.close')}>
          <X size={18} />
        </button>
      </div>
    </header>
  );
}
