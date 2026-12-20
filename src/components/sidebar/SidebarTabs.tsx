import { Mountain, MountainSnow, Route, Snowflake } from 'lucide-react';
import type { BrowserTab } from '../../app/urlState';
import { useI18n } from '../../lib/i18n';

interface SidebarTabsProps {
  tab: BrowserTab;
  onTabChange: (tab: BrowserTab) => void;
}

export function SidebarTabs({ tab, onTabChange }: SidebarTabsProps) {
  const { t } = useI18n();

  return (
    <nav
      className="mode-tabs"
      aria-label={`${t('tab.summits')} / ${t('tab.routes')} / ${t('tab.ice')} / ${t('tab.ski')}`}
    >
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
      <button
        type="button"
        className={`mode-tab${tab === 'ice' ? ' is-active' : ''}`}
        onClick={() => onTabChange('ice')}
        aria-pressed={tab === 'ice'}
      >
        <Snowflake size={13} />
        <span>{t('tab.ice')}</span>
      </button>
      <button
        type="button"
        className={`mode-tab${tab === 'ski' ? ' is-active' : ''}`}
        onClick={() => onTabChange('ski')}
        aria-pressed={tab === 'ski'}
      >
        <MountainSnow size={13} />
        <span>{t('tab.ski')}</span>
      </button>
    </nav>
  );
}
