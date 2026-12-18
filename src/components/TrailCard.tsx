import { ArrowLeft, ExternalLink, MapPin, Play, Square, X } from 'lucide-react';
import type { NearbyTrail, Summit } from '../types';
import { fmtCoord, fmtTrailDistance } from '../lib/format';
import { estimateTrailMinutes, fmtTrailTime, trailLevel } from '../lib/trailInfo';

interface TrailCardProps {
  trail: NearbyTrail;
  peak: Summit;
  walking: boolean;
  onWalkToggle: () => void;
  onBack: () => void;
  onClose: () => void;
}

function sentence(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function networkLabel(value: string): string {
  const labels: Record<string, string> = {
    iwn: 'International route',
    nwn: 'National route',
    rwn: 'Regional route',
    lwn: 'Local route',
  };
  return labels[value] ?? sentence(value);
}

export function TrailCard({ trail, peak, walking, onWalkToggle, onBack, onClose }: TrailCardProps) {
  const place = `Near ${peak.name}, ${peak.region ?? peak.country}`;
  const osmUrl = trail.wayIds[0] ? `https://www.openstreetmap.org/way/${trail.wayIds[0]}` : null;
  const surface = trail.surface ? sentence(trail.surface) : '—';
  const accessParts = [
    trail.foot ? `Foot ${trail.foot}` : null,
    trail.bicycle ? `Bicycle ${trail.bicycle}` : null,
    trail.horse ? `Horse ${trail.horse}` : null,
  ].filter(Boolean);
  const access = accessParts.length ? accessParts.join(' · ') : '—';
  const official = trail.official === null ? '—' : trail.official ? 'Yes' : 'No';
  const waysLabel = `${trail.count} mapped ${trail.count === 1 ? 'way' : 'ways'}`;
  const nearestLabel = trail.unnamed ? 'Nearest point' : 'From summit';
  const lengthLabel = trail.unnamed ? 'Total length' : 'Trail length';
  const level = trailLevel(trail);
  const timeLabel = fmtTrailTime(estimateTrailMinutes(trail));

  return (
    <aside className="detail-card trail-card" aria-label={`Trail profile: ${trail.name}`}>
      <header className="detail-top">
        <span className="detail-eyebrow">Trail profile</span>
        <button type="button" className="icon-close" onClick={onClose} aria-label="Close trail profile">
          <X size={16} />
        </button>
      </header>

      <p className="detail-place">
        <MapPin size={12} strokeWidth={2} />
        <span>{place}</span>
      </p>

      <h2 className="detail-name">{trail.name}</h2>

      <p className="trail-kind">
        <span className="trail-kind-swatch" style={{ background: trail.color }} />
        <span>{trail.kind}</span>
        <span className="trail-kind-sep">·</span>
        <span>{waysLabel}</span>
        {trail.reachesSummit && (
          <>
            <span className="trail-kind-sep">·</span>
            <span>Reaches summit</span>
          </>
        )}
      </p>

      <div
        className="trail-stats"
        aria-label={`${fmtTrailDistance(trail.distanceKm)} from summit, ${fmtTrailDistance(trail.lengthKm)} long, about ${timeLabel} one way, ${level} difficulty`}
      >
        <div className="trail-stat">
          <span className="trail-stat-num">{fmtTrailDistance(trail.distanceKm)}</span>
          <span className="trail-stat-label">{nearestLabel}</span>
        </div>
        <div className="trail-stat">
          <span className="trail-stat-num">{fmtTrailDistance(trail.lengthKm)}</span>
          <span className="trail-stat-label">{lengthLabel}</span>
        </div>
        <div className="trail-stat">
          <span className="trail-stat-num">{timeLabel}</span>
          <span className="trail-stat-label">Est. time · one way</span>
        </div>
      </div>

      <dl className="detail-facts">
        <div>
          <dt>Type</dt>
          <dd>{trail.kind}</dd>
        </div>
        <div>
          <dt>Nearest summit</dt>
          <dd>{peak.name}</dd>
        </div>
        <div>
          <dt>Range</dt>
          <dd>{peak.range ?? '—'}</dd>
        </div>
        <div>
          <dt>Region</dt>
          <dd>{peak.region ?? peak.country}</dd>
        </div>
        <div>
          <dt>Surface</dt>
          <dd>{surface}</dd>
        </div>
        <div>
          <dt>Official route</dt>
          <dd>{official}</dd>
        </div>
        <div>
          <dt>Difficulty</dt>
          <dd>{level}</dd>
        </div>
        {trail.difficulty && (
          <div>
            <dt>Trail grade</dt>
            <dd>{trail.difficulty}</dd>
          </div>
        )}
        {trail.ref && (
          <div>
            <dt>Route ref</dt>
            <dd>{trail.ref}</dd>
          </div>
        )}
        {trail.network && (
          <div>
            <dt>Route network</dt>
            <dd>{networkLabel(trail.network)}</dd>
          </div>
        )}
        <div className="fact-wide">
          <dt>Access</dt>
          <dd className="fact-value-right">{access}</dd>
        </div>
        {trail.nearest && (
          <div className="fact-wide">
            <dt>Closest point</dt>
            <dd className="mono">{fmtCoord(trail.nearest[1], trail.nearest[0])}</dd>
          </div>
        )}
      </dl>

      <div className="detail-actions">
        <button
          type="button"
          className={`detail-btn primary${walking ? ' is-active' : ''}`}
          onClick={onWalkToggle}
          aria-pressed={walking}
          title={walking ? 'Stop walking this trail' : 'Walk along this trail from start to end in satellite view'}
        >
          {walking ? <Square size={14} /> : <Play size={15} />}
          <span>{walking ? 'Stop walk' : 'Walk in satellite'}</span>
        </button>
        <button type="button" className="detail-btn ghost" onClick={onBack}>
          <ArrowLeft size={15} />
          <span>Back to summit</span>
        </button>
      </div>

      {osmUrl && (
        <footer className="detail-links">
          <a href={osmUrl} target="_blank" rel="noreferrer">
            OpenStreetMap <ExternalLink size={11} />
          </a>
        </footer>
      )}
    </aside>
  );
}
