import { ChevronDown, Dices, Route as RouteIcon, Satellite } from 'lucide-react';
import type { RouteActivity } from '../../types';
import type { Theme } from '../../lib/theme';
import { levelLabel, useI18n } from '../../lib/i18n';
import { elevationLegend, ROUTE_COLORS } from '../../map/mapStyle';
import type { RouteGradeOption } from '../Sidebar';
import { MAP_ROUTE_ACTIVITIES } from './mapModel';

export function MapLegend({
  theme,
  routesOn,
  routeActivity,
  mobileOpen = false,
}: {
  theme: Theme;
  routesOn: boolean;
  routeActivity: RouteActivity | 'all';
  mobileOpen?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div
      id="map-legend"
      className={`map-legend${mobileOpen ? ' is-mobile-open' : ''}`}
      aria-label={t('map.legendAria')}
    >
      <span className="legend-title">{t('map.legend')}</span>
      <ul>
        {elevationLegend(theme).map((item, index) => (
          <li key={item.label}>
            <span className="legend-dot" style={{ background: item.color }} />
            {t(['band.under1000', 'band.1000', 'band.2000', 'band.3000', 'band.4000', 'band.5000'][index] ?? item.label)}
          </li>
        ))}
      </ul>
      {routesOn && (
        <div className="legend-routes">
          <span className="legend-title">{t('map.routeLegend')}</span>
          <ul>
            {MAP_ROUTE_ACTIVITIES.map((activity) => (
              <li
                key={activity}
                className={routeActivity !== 'all' && routeActivity !== activity ? 'is-muted' : undefined}
              >
                <span className="legend-dot" style={{ background: ROUTE_COLORS[activity] }} />
                {t(`routes.option.${activity}`)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function MapCredit({ satellite }: { satellite: boolean }) {
  const { t } = useI18n();
  return (
    <div className="map-credit">
      © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>{' '}
      · <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> ·{' '}
      {satellite && (
        <>
          {t('map.imagery')}{' '}
          <a href="https://www.esri.com/" target="_blank" rel="noreferrer">
            Esri, Maxar, Earthstar Geographics, GIS User Community
          </a>
          ·{' '}
        </>
      )}
      {t('map.relief')}{' '}
      <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noreferrer">Mapzen</a>
    </div>
  );
}

export function MapTopActions({
  routeActivity,
  onRouteActivityChange,
  routeGrade,
  onRouteGradeChange,
  routeGradeOptions,
  routesOn,
  satellite,
  onToggleSatellite,
  canRandom,
  onRandom,
}: {
  routeActivity: RouteActivity | 'all';
  onRouteActivityChange: (value: RouteActivity | 'all') => void;
  routeGrade: string;
  onRouteGradeChange: (value: string) => void;
  routeGradeOptions: RouteGradeOption[];
  routesOn: boolean;
  satellite: boolean;
  onToggleSatellite: () => void;
  canRandom: boolean;
  onRandom: () => void;
}) {
  const { t, lang } = useI18n();
  return (
    <div className="map-top-actions">
      <label
        className={`map-route-filter${routeActivity !== 'all' ? ' is-active' : ''}`}
        title={t('map.routeFilterTitle')}
      >
        <RouteIcon size={15} className="map-route-filter-icon" aria-hidden="true" />
        <select
          value={routeActivity}
          onChange={(event) => onRouteActivityChange(event.target.value as RouteActivity | 'all')}
          disabled={!routesOn}
          aria-label={t('map.routeFilterAria')}
        >
          <option value="all">{t('routes.option.all')}</option>
          {MAP_ROUTE_ACTIVITIES.map((activity) => (
            <option key={activity} value={activity}>
              {t(`routes.option.${activity}`)}
            </option>
          ))}
        </select>
        <ChevronDown size={12} className="map-route-filter-chevron" aria-hidden="true" />
      </label>
      {routeGradeOptions.length > 0 && (
        <label
          className={`map-route-filter map-grade-filter${routeGrade !== 'all' ? ' is-active' : ''}`}
          title={t('map.gradeFilterTitle')}
        >
          <select
            value={routeGrade}
            onChange={(event) => onRouteGradeChange(event.target.value)}
            disabled={!routesOn}
            aria-label={t('map.gradeFilterAria')}
          >
            <option value="all">{t('routes.grade.all')}</option>
            {routeGradeOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label === 'No grade listed'
                  ? t('grade.noGrade')
                  : option.group === 'Ski'
                    ? levelLabel(option.label, lang)
                    : option.label}
              </option>
            ))}
          </select>
          <ChevronDown size={12} className="map-route-filter-chevron" aria-hidden="true" />
        </label>
      )}
      <button
        type="button"
        className={`map-layer-toggle${satellite ? ' is-active' : ''}`}
        onClick={onToggleSatellite}
        aria-pressed={satellite}
        title={satellite ? t('map.toMap') : t('map.toSatellite')}
        aria-label={satellite ? t('map.toMap') : t('map.toSatellite')}
      >
        <Satellite size={15} />
        <span>{t('map.satellite')}</span>
      </button>
      <button
        type="button"
        className="map-random"
        onClick={onRandom}
        disabled={!canRandom}
        title={t('map.randomTitle')}
        aria-label={t('map.randomTitle')}
      >
        <Dices size={15} />
        <span>{t('map.random')}</span>
      </button>
    </div>
  );
}
