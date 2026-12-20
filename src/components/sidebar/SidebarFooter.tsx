import { useI18n } from '../../lib/i18n';

export function SidebarFooter() {
  const { t } = useI18n();

  return (
    <footer className="sidebar-foot">
      <span>{t('footer.data')}</span>
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
        OpenStreetMap
      </a>
      <i>·</i>
      <a href="https://github.com/open-peaks/data" target="_blank" rel="noreferrer">
        Open Peaks
      </a>
      <i>·</i>
      <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">
        Natural Earth
      </a>
      <i>·</i>
      <a href="https://www.wikidata.org/" target="_blank" rel="noreferrer">
        Wikidata
      </a>
      <i>·</i>
      <a href="https://www.andrewkirmse.com/prominence-update-2023" target="_blank" rel="noreferrer">
        Kirmse
      </a>
    </footer>
  );
}
