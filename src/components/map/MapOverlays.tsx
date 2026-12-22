import { Dices, Route as RouteIcon, Satellite } from 'lucide-react';
import type { RouteActivity } from '../../types';
import type { Theme } from '../../lib/theme';
import { levelLabel, useI18n } from '../../lib/i18n';
import { elevationLegend, ROUTE_COLORS, SKI_STATUS_COLORS } from '../../map/mapStyle';
import type { RouteGradeOption } from '../Sidebar';
import { SelectMenu, type SelectMenuOption } from '../SelectMenu';
import { MAP_ROUTE_ACTIVITIES } from './mapModel';

export function MapLegend({
  theme,
  routesOn,
  routeActivity,
  mobileOpen = false,
  stationActive = false,
}: {
  theme: Theme;
  routesOn: boolean;
  routeActivity: RouteActivity | 'all';
  mobileOpen?: boolean;
  stationActive?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div
      id="map-legend"
      className={`map-legend${mobileOpen ? ' is-mobile-open' : ''}`}
      aria-label={t('map.legendAria')}
    >
      {!stationActive && (
        <>
          <span className="legend-title">{t('map.legend')}</span>
          <ul>
            {elevationLegend(theme).map((item, index) => (
              <li key={item.label}>
                <span className="legend-dot" style={{ background: item.color }} />
                {t(['band.under1000', 'band.1000', 'band.2000', 'band.3000', 'band.4000', 'band.5000'][index] ?? item.label)}
              </li>
            ))}
          </ul>
        </>
      )}
      {stationActive ? (
        <div className="legend-routes legend-station">
          <span className="legend-title">{t('map.stationLegend')}</span>
          <ul>
            {(['groomed', 'open', 'closed', 'unknown'] as const).map((status) => (
              <li key={status}>
                <span className="legend-dot" style={{ background: SKI_STATUS_COLORS[status] }} />
                {t(`ski.status.${status}`)}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        routesOn && (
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
        )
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
      <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noreferrer">Mapzen</a> ·{' '}
      {t('map.skiRuns')}{' '}
      <a href="https://openskidata.org/" target="_blank" rel="noreferrer">OpenSkiData</a>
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
  const activityOptions: SelectMenuOption[] = [
    { value: 'all', label: t('routes.option.all') },
    ...MAP_ROUTE_ACTIVITIES.map((activity) => ({
      value: activity,
      label: t(`routes.option.${activity}`),
    })),
  ];
  const gradeOptions: SelectMenuOption[] = [
    { value: 'all', label: t('routes.grade.all') },
    ...routeGradeOptions.map((option) => ({
      value: option.value,
      label:
        option.label === 'No grade listed'
          ? t('grade.noGrade')
          : option.group === 'Ski'
            ? levelLabel(option.label, lang)
            : option.label,
    })),
  ];
  return (
    <div className="map-top-actions">
      <SelectMenu
        value={routeActivity}
        options={activityOptions}
        onChange={(value) => onRouteActivityChange(value as RouteActivity | 'all')}
        ariaLabel={t('map.routeFilterAria')}
        title={t('map.routeFilterTitle')}
        icon={<RouteIcon size={15} className="map-route-filter-icon" aria-hidden="true" />}
        disabled={!routesOn}
      />
      {routeGradeOptions.length > 0 && (
        <SelectMenu
          className="map-grade-filter"
          value={routeGrade}
          options={gradeOptions}
          onChange={onRouteGradeChange}
          ariaLabel={t('map.gradeFilterAria')}
          title={t('map.gradeFilterTitle')}
          disabled={!routesOn}
        />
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
