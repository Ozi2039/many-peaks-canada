import { Mountain, Route } from 'lucide-react';
import { useI18n } from '../../lib/i18n';

interface SidebarTabsProps {
  tab: 'summits' | 'routes';
  onTabChange: (tab: 'summits' | 'routes') => void;
}

export function SidebarTabs({ tab, onTabChange }: SidebarTabsProps) {
  const { t } = useI18n();

  return (
    <nav className="mode-tabs" aria-label={t('tab.summits') + ' / ' + t('tab.routes')}>
      <button
        type="button"
        className={`mode-tab${tab === 'summits' ? ' is-active' : ''}`}
        onClick={() => onTabChange('summits')}
        aria-pressed={tab === 'summits'}
      >
        <Mountain size={13} />
        <span>{t('tab.summits')}</span>
      </button>
      <button
        type="button"
        className={`mode-tab${tab === 'routes' ? ' is-active' : ''}`}
        onClick={() => onTabChange('routes')}
        aria-pressed={tab === 'routes'}
      >
        <Route size={13} />
        <span>{t('tab.routes')}</span>
      </button>
    </nav>
  );
}
