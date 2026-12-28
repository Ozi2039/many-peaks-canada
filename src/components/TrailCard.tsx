import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bookmark, Check, ChevronDown, ExternalLink, Info, LocateFixed, MapPin, MountainSnow, Play, Share2, Snowflake, Square, X } from 'lucide-react';
import type { NearbyTrail, Summit } from '../types';
import { fmtCoord, fmtInt, fmtTrailDistance } from '../lib/format';
import { loadRoutePhoto, type PeakPhoto } from '../lib/photo';
import { estimateTrailMinutes, fmtTrailTime, trailLevel } from '../lib/trailInfo';
import type { RouteDetail } from '../lib/routeDetail';
import { describeRoute } from '../lib/routeInfo';
import { computeElevationGain } from '../lib/elevation';
import { loadIceConditionForPoint, type IceCondition } from '../lib/ice';
import { loadSkiConditionForPoint, type SkiCondition } from '../lib/ski';
import { loadNearTown, type NearTown } from '../lib/town';
import { useSheetDrag } from '../lib/useSheetDrag';
import {
  accessValueLabel,
  activityLabel,
  climbingGradeLabel,
  difficultyLabel,
  kindLabel,
  levelLabel,
  networkLabel,
  styleLabel,
  surfaceLabel,
  useI18n,
} from '../lib/i18n';

interface TrailCardProps {
  trail: NearbyTrail;
  peak: Summit | null;
  routeDetail?: RouteDetail | null;
  walking: boolean;
  navigating: boolean;
  navigationError?: string | null;
  saved?: boolean;
  onToggleSaved?: () => void;
  onNavigateToggle: () => void;
  onWalkToggle: () => void;
  onBack?: () => void;
  onClose: () => void;
  onHide: () => void;
}

function sentence(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function roadAccessLabel(km: number | null, t: (key: string, vars?: Record<string, string | number>) => string): string {
  if (km === null) return t('trail.noRoad');
  if (km < 0.05) return t('trail.atRoad');
  const metres = Math.round((km * 1000) / 50) * 50;
  if (metres >= 1000) return t('trail.withinRoad');
  return t('trail.fromRoad', { metres });
}

function StarRating({ rating, label }: { rating: number; label: string }) {
  const clamped = Math.max(0, Math.min(5, rating));
  const percent = (clamped / 5) * 100;
  return (
    <span className="mp-rating-stars" role="img" aria-label={label} title={label}>
      <span className="mp-rating-stars-base" aria-hidden="true">★★★★★</span>
      <span className="mp-rating-stars-fill" style={{ width: `${percent}%` }} aria-hidden="true">★★★★★</span>
    </span>
  );
}

function gradeSourceLabel(source: string, lang: 'en' | 'fr'): string {
  if (lang !== 'fr') return source;
  const labels: Record<string, string> = {
    'Mountain Project': 'Mountain Project',
    'OSM bouldering grade': 'Cotation de bloc OSM',
    'OSM alpine grade': 'Cotation alpine OSM',
    'OSM trail difficulty': 'Difficulté de sentier OSM',
  };
  return labels[source] ?? source;
}

export function TrailCard({ trail, peak, routeDetail, walking, navigating, navigationError, saved = false, onToggleSaved, onNavigateToggle, onWalkToggle, onBack, onClose, onHide }: TrailCardProps) {
  const { t, lang } = useI18n();
  const sheetDrag = useSheetDrag(onClose);
  const [photo, setPhoto] = useState<PeakPhoto | null>(null);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [shared, setShared] = useState(false);
  const shareTimer = useRef<number | null>(null);
  const [gain, setGain] = useState<number | null | undefined>(undefined);
  const iceRoute = trail.activity === 'ice' || trail.activity === 'mixed';
  const iceCoords = iceRoute ? (trail.point ?? trail.nearest) : null;
  const iceLon = iceCoords ? iceCoords[0] : null;
  const iceLat = iceCoords ? iceCoords[1] : null;
  const [ice, setIce] = useState<IceCondition | null | undefined>(undefined);
  const skiRoute = trail.activity === 'ski';
  const skiCoords = skiRoute ? (trail.point ?? trail.nearest) : null;
  const skiLon = skiCoords ? skiCoords[0] : null;
  const skiLat = skiCoords ? skiCoords[1] : null;
  const [ski, setSki] = useState<SkiCondition | null | undefined>(undefined);
  const [nearTown, setNearTown] = useState<NearTown | null>(null);
  const placeCoords = trail.point ?? trail.nearest;
  const placeLon = placeCoords ? placeCoords[0] : null;
  const placeLat = placeCoords ? placeCoords[1] : null;

  useEffect(() => {
    return () => {
      if (shareTimer.current != null) window.clearTimeout(shareTimer.current);
    };
  }, []);

  const handleShare = async () => {
    const url = window.location.href;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${trail.name} — Many Peaks Canada`,
          url,
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const field = document.createElement('textarea');
      field.value = url;
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.appendChild(field);
      field.select();
      document.execCommand('copy');
      field.remove();
    }
    setShared(true);
    if (shareTimer.current != null) window.clearTimeout(shareTimer.current);
    shareTimer.current = window.setTimeout(() => setShared(false), 1800);
  };

  useEffect(() => {
    let alive = true;
    setPhoto(null);
    setPhotoFailed(false);
    loadRoutePhoto(trail, peak).then((next) => {
      if (alive) setPhoto(next);
    });
    return () => {
      alive = false;
    };
  }, [trail, peak]);

  useEffect(() => {
    let alive = true;
    setGain(undefined);
    if (!trail.lines || trail.lines.length === 0) {
      setGain(null);
      return;
    }
    computeElevationGain(trail.lines)
      .then((value) => {
        if (alive) setGain(value);
      })
      .catch(() => {
        if (alive) setGain(null);
      });
    return () => {
      alive = false;
    };
  }, [trail.id, trail.lines]);

  useEffect(() => {
    let alive = true;
    setIce(undefined);
    if (iceLat == null || iceLon == null) {
      setIce(null);
      return;
    }
    loadIceConditionForPoint(iceLat, iceLon)
      .then((next) => {
        if (alive) setIce(next);
      })
      .catch(() => {
        if (alive) setIce(null);
      });
    return () => {
      alive = false;
    };
  }, [trail.id, iceLat, iceLon]);

  useEffect(() => {
    let alive = true;
    setSki(undefined);
    if (skiLat == null || skiLon == null) {
      setSki(null);
      return;
    }
    loadSkiConditionForPoint(skiLat, skiLon)
      .then((next) => {
        if (alive) setSki(next);
      })
      .catch(() => {
        if (alive) setSki(null);
      });
    return () => {
      alive = false;
    };
  }, [trail.id, skiLat, skiLon]);

  useEffect(() => {
    let alive = true;
    setNearTown(null);
    if (peak?.name || trail.peakName || placeLat == null || placeLon == null) return;
    loadNearTown(placeLat, placeLon, lang).then((next) => {
      if (alive) setNearTown(next);
    });
    return () => {
      alive = false;
    };
  }, [trail.id, peak?.name, trail.peakName, placeLat, placeLon, lang]);

  const regionLabel = trail.region ?? peak?.region ?? peak?.country ?? null;
  const placePeak = peak?.name ?? trail.peakName ?? null;
  const placeRegion = regionLabel ?? peak?.country ?? null;
  const townRegion = nearTown?.region ?? regionLabel;
  const place = placePeak
    ? placeRegion
      ? t('trail.place', { peak: placePeak, region: placeRegion })
      : t('trail.placePeak', { peak: placePeak })
    : nearTown
      ? townRegion
        ? t('trail.place', { peak: nearTown.town, region: townRegion })
        : t('trail.placePeak', { peak: nearTown.town })
      : regionLabel
        ? t('trail.placeRegion', { region: regionLabel })
        : t('trail.placeCountry');
  const sourceLabel =
    trail.source === 'openbeta'
      ? 'OpenBeta'
      : trail.source === 'mountainproject'
        ? 'Mountain Project'
        : trail.source === 'fqme'
          ? 'FQME'
          : trail.source === 'escaladequebec'
            ? 'Escalade Québec'
            : 'OpenStreetMap';
  const linkLabel = sourceLabel;
  const osmUrl = trail.url ?? (trail.wayIds[0] ? `https://www.openstreetmap.org/way/${trail.wayIds[0]}` : null);
  const mpUrl =
    [trail.mountainProjectUrl, trail.gradeSourceUrl, trail.imageSourceUrl].find((url) =>
      /^https?:\/\/(www\.)?mountainproject\.com\/route\/\d+/i.test(url ?? ''),
    ) ?? null;
  const fqmeUrl = trail.fqmeUrl ?? null;
  const escaladeQuebecUrl = trail.escaladeQuebecUrl ?? null;
  const sourceLinks: Array<{ key: string; href: string; label: string }> = [];
  if (mpUrl) sourceLinks.push({ key: 'mp', href: mpUrl, label: t('trail.mountainProject') });
  if (fqmeUrl) sourceLinks.push({ key: 'fqme', href: fqmeUrl, label: t('trail.fqme') });
  if (escaladeQuebecUrl) {
    sourceLinks.push({ key: 'eq', href: escaladeQuebecUrl, label: t('trail.escaladeQuebec') });
  }
  if (!sourceLinks.length && osmUrl) {
    sourceLinks.push({ key: 'osm', href: osmUrl, label: t('trail.openStreetMap') });
  }
  const rating = typeof trail.rating === 'number' && trail.rating > 0 ? Math.min(5, trail.rating) : null;
  const ratingText = rating != null
    ? rating.toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    : null;
  const surface = trail.surface ? sentence(surfaceLabel(trail.surface, lang)) : '—';
  const accessParts = [
    trail.access ? sentence(accessValueLabel(trail.access, lang)) : null,
    trail.foot ? `${t('trail.foot')}: ${accessValueLabel(trail.foot, lang)}` : null,
    trail.bicycle ? `${t('trail.bicycle')}: ${accessValueLabel(trail.bicycle, lang)}` : null,
    trail.horse ? `${t('trail.horse')}: ${accessValueLabel(trail.horse, lang)}` : null,
  ].filter(Boolean);
  const access = accessParts.join(' · ');
  const baseAbout =
    trail.description?.trim() ||
    (peak
      ? describeRoute(trail, peak.name, peak.region ?? peak.country, lang)
      : describeRoute(trail, regionLabel ?? t('trail.placeCountry'), null, lang));
  const about = trail.gradeDetails
    ? `${baseAbout} ${t('trail.gradeDetails', { grade: trail.gradeDetails })}`
    : baseAbout;
  const official = trail.official === null ? '—' : trail.official ? t('common.yes') : t('common.no');
  const waysLabel = t(trail.count === 1 ? 'trail.waysOne' : 'trail.waysMany', { count: trail.count });
  const nearestLabel = trail.unnamed ? t('trail.nearestPoint') : t('trail.fromSummit');
  const isHikeLike = trail.activity === 'hike' || trail.activity === 'mountaineering';
  const isSki = trail.activity === 'ski';
  const level = trailLevel(trail);
  const levelText = levelLabel(level, lang);
  const hasLength = trail.lengthKm > 0;
  const timeLabel = hasLength ? fmtTrailTime(estimateTrailMinutes(trail)) : '—';
  const activityText = activityLabel(trail.activity, lang);
  const eyebrow = trail.activity === 'hike' ? t('detail.trailProfile') : t('detail.routeProfile');
  const lengthLabel = trail.unnamed
    ? t('trail.totalLength')
    : trail.activity === 'hike'
      ? t('trail.trailLength')
      : t('trail.routeLength');
  const gradeText = trail.grade ? (isSki ? levelLabel(trail.grade, lang) : climbingGradeLabel(trail.grade, trail.activity, lang)) : null;
  const statGrade = gradeText ?? (isSki && hasLength ? levelText : '—');
  const gradeIsWord = /[A-Za-zÀ-ÿ]/.test(statGrade);
  const lengthValue = hasLength ? fmtTrailDistance(trail.lengthKm) : '—';
  const statCells = peak
    ? isHikeLike
      ? [
          { value: fmtTrailDistance(trail.distanceKm), label: nearestLabel, word: false },
          { value: lengthValue, label: lengthLabel, word: false },
          { value: timeLabel, label: t('trail.estTime'), word: false },
        ]
      : [
          { value: fmtTrailDistance(trail.distanceKm), label: nearestLabel, word: false },
          { value: statGrade, label: t('trail.grade'), word: gradeIsWord },
          { value: lengthValue, label: lengthLabel, word: false },
        ]
    : isHikeLike
      ? [
          { value: lengthValue, label: lengthLabel, word: false },
          { value: timeLabel, label: t('trail.estTime'), word: false },
        ]
      : [
          { value: statGrade, label: t('trail.grade'), word: gradeIsWord },
          { value: lengthValue, label: lengthLabel, word: false },
        ];
  const statsLabel = statCells.map((cell) => `${cell.label}: ${cell.value}`).join('. ');
  const gainLabel = gain === undefined ? '…' : gain === null ? '—' : `${fmtInt(gain)} m`;

  return (
    <aside
      className="detail-card trail-card"
      aria-label={`${eyebrow}: ${trail.name}`}
      style={sheetDrag.style}
    >
      <div className="sheet-grabber" {...sheetDrag.handleProps} aria-hidden="true">
        <span />
      </div>
      <header className="detail-top">
        <span className="detail-eyebrow">{eyebrow}</span>
        <div className="detail-top-actions">
          {onToggleSaved && (
            <button
              type="button"
              className={`icon-action${saved ? ' is-saved' : ''}`}
              onClick={onToggleSaved}
              aria-pressed={saved}
              aria-label={saved ? t('detail.removeSavedTrailAria', { name: trail.name }) : t('detail.saveAria', { name: trail.name })}
              title={saved ? t('detail.removeSaved') : t('detail.saveTrail')}
            >
              <Bookmark size={15} fill={saved ? 'currentColor' : 'none'} />
            </button>
          )}
          <button
            type="button"
            className={`icon-action${shared ? ' is-copied' : ''}`}
            onClick={() => void handleShare()}
            aria-label={shared ? t('detail.copied') : t('trail.shareAria', { name: trail.name })}
            title={shared ? t('detail.copied') : t('trail.shareTitle')}
          >
            {shared ? <Check size={15} /> : <Share2 size={15} />}
          </button>
          <button
            type="button"
            className="icon-action detail-hide-mobile"
            onClick={onHide}
            aria-label={t('detail.hidePanel')}
            title={t('detail.hidePanelTitle')}
          >
            <ChevronDown size={16} />
          </button>
          <button type="button" className="icon-close" onClick={onClose} aria-label={t('detail.closeRoute')}>
            <X size={16} />
          </button>
        </div>
      </header>

      {photo && !photoFailed && (
        <figure className="detail-photo">
          <a
            className="detail-photo-link"
            href={photo.sourceUrl || trail.url || '#'}
            target="_blank"
            rel="noreferrer"
            aria-label={t('detail.photoSource', { name: trail.name })}
          >
            <img
              src={photo.url}
              alt={t('trail.photoAlt', { name: trail.name, peak: peak?.name ?? regionLabel ?? t('trail.placeCountry') })}
              loading="lazy"
              decoding="async"
              onError={() => setPhotoFailed(true)}
            />
            <figcaption className="detail-photo-credit">
              <span>{photo.caption ?? photo.credit}</span>
              <ExternalLink size={11} aria-hidden="true" />
            </figcaption>
          </a>
        </figure>
      )}

      <p className="detail-place">
        <MapPin size={12} strokeWidth={2} />
        <span>{place}</span>
      </p>

      <h2 className="detail-name">{trail.name}</h2>

      <p className="trail-kind">
        <span className="trail-kind-swatch" style={{ background: trail.color }} />
        <span>{kindLabel(trail.kind, lang)}</span>
        <span className="trail-kind-sep">·</span>
        <span>{sourceLabel}</span>
        {trail.source === 'osm' && trail.hasGeometry && (
          <>
            <span className="trail-kind-sep">·</span>
            <span>{waysLabel}</span>
          </>
        )}
        {trail.reachesSummit && (
          <>
            <span className="trail-kind-sep">·</span>
            <span>{t('trail.reachesSummit')}</span>
          </>
        )}
      </p>

      {rating != null && ratingText != null && (
        <div className="mp-rating-row" title={t('trail.mountainProjectRatingTitle')}>
          <StarRating rating={rating} label={t('trail.mountainProjectRating', { rating: ratingText })} />
          <strong className="mp-rating-score">{ratingText}</strong>
          <span className="mp-rating-outof">/ 5</span>
          <span className="mp-rating-source">Mountain Project</span>
        </div>
      )}

      {sourceLinks.length > 0 && (
        <div className="source-pills">
          {sourceLinks.map((link, index) => (
            <a
              key={link.key}
              className={`mp-pill${index > 0 ? ' source-pill-secondary' : ''}`}
              href={link.href}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={13} />
              <span>{link.label}</span>
            </a>
          ))}
        </div>
      )}

      <div className={`trail-stats${statCells.length === 2 ? ' is-two' : ''}`} aria-label={statsLabel}>
        {statCells.map((cell, index) => (
          <div className="trail-stat" key={index}>
            <span className={`trail-stat-num${cell.word ? ' is-word' : ''}`}>{cell.value}</span>
            <span className="trail-stat-label">{cell.label}</span>
          </div>
        ))}
      </div>

      {iceRoute && iceLat != null && iceLon != null && (
        <section className={`ice-detail${ice ? ` ice-level-${ice.level}` : ''}`} aria-label={t('ice.detail.title')}>
          <div className="ice-detail-head">
            <h3>
              <Snowflake size={12} aria-hidden="true" />
              <span>{t('ice.detail.title')}</span>
            </h3>
            {ice && <span className="ice-badge">{t(`ice.level.${ice.level}`)}</span>}
          </div>
          {ice === undefined && <p className="ice-detail-note">{t('ice.detail.loading')}</p>}
          {ice === null && <p className="ice-detail-note">{t('ice.detail.unavailable')}</p>}
          {ice && (
            <>
              <div className="ice-meter-row">
                <strong className="ice-meter-score">
                  {ice.score}
                  <small>/100</small>
                </strong>
                <div
                  className="ice-meter"
                  role="meter"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={ice.score}
                  aria-label={t('ice.detail.scoreLabel', { score: ice.score })}
                >
                  <span style={{ width: `${ice.score}%` }} />
                </div>
              </div>
              <p className="ice-trend">
                {t(`ice.trend.${ice.trend}`)} · {t('ice.detail.avg7', { temp: Math.round(ice.pastMeanC) })}
              </p>
              <ul className="ice-factors">
                <li>
                  <span>{t('ice.factor.freezeThaw')}</span>
                  <strong>{ice.freezeThawDays}</strong>
                </li>
                <li>
                  <span>{t('ice.factor.rain')}</span>
                  <strong>{Math.round(ice.rain7Mm + ice.rain3Mm)} mm</strong>
                </li>
                <li>
                  <span>{t('ice.factor.snow')}</span>
                  <strong>{Math.round(ice.snow7Cm + ice.snow3Cm)} cm</strong>
                </li>
                <li>
                  <span>{t('ice.factor.next')}</span>
                  <strong>{Math.round(ice.nextMaxC)}°C</strong>
                </li>
              </ul>
              <p className="ice-disclaimer">
                <Info size={12} aria-hidden="true" />
                <span>{t('ice.disclaimer')}</span>
              </p>
            </>
          )}
        </section>
      )}

      {skiRoute && skiLat != null && skiLon != null && (
        <section className={`ice-detail${ski ? ` ice-level-${ski.level}` : ''}`} aria-label={t('ski.detail.title')}>
          <div className="ice-detail-head">
            <h3>
              <MountainSnow size={12} aria-hidden="true" />
              <span>{t('ski.detail.title')}</span>
            </h3>
            {ski && <span className="ice-badge">{t(`ice.level.${ski.level}`)}</span>}
          </div>
          {ski === undefined && <p className="ice-detail-note">{t('ski.detail.loading')}</p>}
          {ski === null && <p className="ice-detail-note">{t('ski.detail.unavailable')}</p>}
          {ski && (
            <>
              <div className="ice-meter-row">
                <strong className="ice-meter-score">
                  {ski.score}
                  <small>/100</small>
                </strong>
                <div
                  className="ice-meter"
                  role="meter"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={ski.score}
                  aria-label={t('ski.detail.scoreLabel', { score: ski.score })}
                >
                  <span style={{ width: `${ski.score}%` }} />
                </div>
              </div>
              <p className="ice-trend">
                {t(`ski.trend.${ski.trend}`)} · {t('ice.detail.avg7', { temp: Math.round(ski.pastMeanC) })}
              </p>
              <ul className="ice-factors">
                <li>
                  <span>{t('ski.factor.snow')}</span>
                  <strong>{Math.round(ski.snow7Cm + ski.snow3Cm)} cm</strong>
                </li>
                <li>
                  <span>{t('ski.factor.rain')}</span>
                  <strong>{Math.round(ski.rain7Mm + ski.rain3Mm)} mm</strong>
                </li>
                <li>
                  <span>{t('ski.factor.coldNights')}</span>
                  <strong>{ski.coldNights}</strong>
                </li>
                <li>
                  <span>{t('ski.factor.next')}</span>
                  <strong>{Math.round(ski.nextMaxC)}°C</strong>
                </li>
              </ul>
              <p className="ice-disclaimer">
                <Info size={12} aria-hidden="true" />
                <span>{t('ski.panel.disclaimer')}</span>
              </p>
            </>
          )}
        </section>
      )}

      <dl className="detail-facts">
        <div>
          <dt>{t('trail.type')}</dt>
          <dd>{kindLabel(trail.kind, lang)}</dd>
        </div>
        <div>
          <dt>{t('trail.activity')}</dt>
          <dd>{activityText}</dd>
        </div>
        {peak && (
          <>
            <div>
              <dt>{t('trail.nearestSummit')}</dt>
              <dd>{peak.name}</dd>
            </div>
            <div>
              <dt>{t('trail.range')}</dt>
              <dd>{peak.range ?? '—'}</dd>
            </div>
          </>
        )}
        <div>
          <dt>{t('trail.region')}</dt>
          <dd>{regionLabel ?? '—'}</dd>
        </div>
        {trail.source === 'osm' && (
          <>
            <div>
              <dt>{t('trail.surface')}</dt>
              <dd>{surface}</dd>
            </div>
            <div>
              <dt>{t('trail.official')}</dt>
              <dd>{official}</dd>
            </div>
          </>
        )}
        {isHikeLike && (
          <div>
            <dt>{t('trail.difficulty')}</dt>
            <dd>{levelText}</dd>
          </div>
        )}
        {trail.difficulty && (
          <div>
            <dt>{t('trail.trailGrade')}</dt>
            <dd>{difficultyLabel(trail.difficulty, lang)}</dd>
          </div>
        )}
        {trail.grade && (
          <div>
            <dt>{t('trail.grade')}</dt>
            <dd>{gradeText}</dd>
          </div>
        )}
        {trail.style && (
          <div>
            <dt>{t('trail.style')}</dt>
            <dd>{styleLabel(trail.style, lang)}</dd>
          </div>
        )}
        {trail.pitches ? (
          <div>
            <dt>{t('trail.pitches')}</dt>
            <dd>{trail.pitches}</dd>
          </div>
        ) : null}
        {trail.oneway && (
          <div>
            <dt>{t('trail.direction')}</dt>
            <dd>{t('trail.oneWay')}</dd>
          </div>
        )}
        {trail.lengthKm > 0 && (
          <div>
            <dt>{t('trail.length')}</dt>
            <dd>{fmtTrailDistance(trail.lengthKm)}</dd>
          </div>
        )}
        <div>
          <dt>{t('trail.elevationGain')}</dt>
          <dd>{gainLabel}</dd>
        </div>
        {trail.ref && (
          <div>
            <dt>{t('trail.routeRef')}</dt>
            <dd>{trail.ref}</dd>
          </div>
        )}
        {trail.network && (
          <div>
            <dt>{t('trail.routeNetwork')}</dt>
            <dd>{networkLabel(trail.network, lang)}</dd>
          </div>
        )}
        {trail.roadAccessKm !== undefined && (
          <div className="fact-wide">
            <dt>{t('trail.roadAccess')}</dt>
            <dd className="fact-value-right">{roadAccessLabel(trail.roadAccessKm, t)}</dd>
          </div>
        )}
        {trail.source === 'osm' && access && (
          <div className="fact-wide">
            <dt>{t('trail.access')}</dt>
            <dd className="fact-value-right">{access}</dd>
          </div>
        )}
        {trail.nearest && (
          <div className="fact-wide">
            <dt>{t('trail.closestPoint')}</dt>
            <dd className="mono">{fmtCoord(trail.nearest[1], trail.nearest[0])}</dd>
          </div>
        )}
      </dl>

      <section className="route-about" aria-label={t('trail.about')}>
        <h3>{t('trail.about')}</h3>
        <p>{about}</p>
        {trail.gradeSource && (
          <p className="route-about-source">
            {t('trail.gradeSource')}{' '}
            {trail.gradeSourceUrl ? (
              <a href={trail.gradeSourceUrl} target="_blank" rel="noreferrer">
                {gradeSourceLabel(trail.gradeSource, lang)} <ExternalLink size={10} />
              </a>
            ) : (
              gradeSourceLabel(trail.gradeSource, lang)
            )}
          </p>
        )}
      </section>

      {isSki &&
        routeDetail &&
        (routeDetail.areaKind || routeDetail.descentSections.length > 0 || routeDetail.oneWayDescent) && (
        <section className="ski-detail" aria-label={`${t('trail.skiTerrain')} · ${t('trail.descentSections')}`}>
          <div className="ski-detail-head">
            <h3>{t('trail.skiTerrain')}</h3>
            {routeDetail.areaKind && (
              <span>{routeDetail.areaKind === 'ski-area' ? t('trail.skiArea') : t('trail.bowl')}</span>
            )}
          </div>
          {routeDetail.areaKind && (
            <p className="ski-detail-area">{routeDetail.areaName ?? t('trail.bowlFallback')}</p>
          )}
          {routeDetail.oneWayDescent && <p className="ski-detail-note">{t('trail.oneWayDescent')}</p>}
          <div className="ski-detail-head ski-detail-head-second">
            <h3>{t('trail.descentSections')}</h3>
            <span>
              {routeDetail.descentSections.length > 0
                ? t('trail.mapped', { count: routeDetail.descentSections.length })
                : t('trail.noneMapped')}
            </span>
          </div>
          {routeDetail.descentSections.length > 0 ? (
            <ul className="ski-descents">
              {routeDetail.descentSections.slice(0, 8).map((section) => (
                <li key={section.id}>
                  <span className="ski-descent-swatch" aria-hidden="true" />
                  <span className="ski-descent-name">{section.name}</span>
                  <span className="ski-descent-meta">
                    {[
                      section.grade ? levelLabel(section.grade, lang) : null,
                      section.lengthKm > 0 ? fmtTrailDistance(section.lengthKm) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || t('trail.descentRun')}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ski-detail-note">{t('trail.noDescents')}</p>
          )}
        </section>
      )}

      <div className="detail-actions">
        <button
          type="button"
          className={`detail-btn primary detail-btn-wide${navigating ? ' is-active' : ''}`}
          onClick={onNavigateToggle}
          aria-pressed={navigating}
          title={navigating ? t('trail.navigateTitleOn') : t('trail.navigateTitleOff')}
        >
          {navigating ? <Square size={14} /> : <LocateFixed size={15} />}
          <span>{navigating ? t('trail.stopNavigate') : t('trail.navigate')}</span>
        </button>
        {trail.hasGeometry && (
          <button
            type="button"
            className={`detail-btn primary${walking ? ' is-active' : ''}`}
            onClick={onWalkToggle}
            aria-pressed={walking}
            title={walking ? t('trail.walkTitleOn') : t('trail.walkTitleOff')}
          >
            {walking ? <Square size={14} /> : <Play size={15} />}
            <span>{walking ? t('trail.stopWalk') : t('trail.walk')}</span>
          </button>
        )}
        {onBack && (
          <button type="button" className="detail-btn ghost" onClick={onBack}>
            <ArrowLeft size={15} />
            <span>{t('trail.back')}</span>
          </button>
        )}
      </div>
      {navigationError && (
        <p className="detail-nav-error" role="alert">
          {navigationError}
        </p>
      )}

      {osmUrl && (
        <footer className="detail-links">
          <a href={osmUrl} target="_blank" rel="noreferrer">
            {linkLabel} <ExternalLink size={11} />
          </a>
        </footer>
      )}
    </aside>
  );
}
