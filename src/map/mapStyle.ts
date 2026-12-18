import type { StyleSpecification } from 'maplibre-gl';
import baseStyle from './baseStyle.json';

export const PEAK_COLORS = {
  foothill: '#d2a273', // 1,000–1,999 m
  low: '#c07a4f', // 2,000–2,999 m
  mid: '#d4572b', // 3,000–3,999 m
  high: '#ad381b', // 4,000–4,999 m
  elite: '#3f1d15', // 5,000 m and above
} as const;

export const ELEVATION_LEGEND = [
  { label: '1,000–1,999 m', color: PEAK_COLORS.foothill },
  { label: '2,000–2,999 m', color: PEAK_COLORS.low },
  { label: '3,000–3,999 m', color: PEAK_COLORS.mid },
  { label: '4,000–4,999 m', color: PEAK_COLORS.high },
  { label: '5,000 m +', color: PEAK_COLORS.elite },
];

export const TRAIL_CLASSES = ['path', 'track', 'footway', 'steps', 'bridleway'] as const;

export const TRAIL_COLORS: Record<string, string> = {
  path: '#d4572b',
  track: '#b07a2a',
  footway: '#2f7f86',
  steps: '#7a5aa6',
  bridleway: '#4f7a3a',
};

export const TRAIL_KIND_LABELS: Record<string, string> = {
  path: 'Path',
  track: 'Track',
  footway: 'Footpath',
  steps: 'Steps',
  bridleway: 'Bridleway',
};

export const TRAIL_LAYER_IDS = [
  'selected-trails-casing',
  'selected-trails-line',
  'focus-trail-glow',
  'focus-trail-casing',
  'focus-trail-line',
];

export const TERRAIN_SOURCE = {
  type: 'raster-dem' as const,
  tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
  tileSize: 256,
  encoding: 'terrarium' as const,
  maxzoom: 13,
  attribution: 'Terrain: Mapzen · AWS Open Data',
};

export const DEFAULT_EXAGGERATION = 1.32;

/** Aerial imagery used by the satellite base-map option. */
export const SATELLITE_SOURCE = {
  type: 'raster' as const,
  tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
  tileSize: 256,
  maxzoom: 18,
  attribution: 'Imagery: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
};

/* The same imagery at half the logical tile size asks MapLibre for one extra
   zoom level. High-density screens then get native pixels instead of a
   stretched 256 px tile. It is only shown when the screen can use the detail. */
export const SATELLITE_HD_SOURCE = {
  ...SATELLITE_SOURCE,
  tileSize: 128,
};

export const SATELLITE_LAYER_ID = 'satellite-imagery';
export const SATELLITE_HD_LAYER_ID = 'satellite-imagery-hd';

export const HILLSHADE_LAYER_ID = 'relief-hillshade';
export const LOW_LABEL_LAYER_ID = 'summit-labels-low';
export const LOW_LABEL_MINZOOM = 10.4;

/** Warm atmosphere for the tilted 3D horizon. */
export const SKY_STYLE = {
  'sky-color': '#d5e0de',
  'sky-horizon-blend': 0.68,
  'horizon-color': '#f8f0e2',
  'horizon-fog-blend': 0.62,
  'fog-color': '#f3ebdd',
  'fog-ground-blend': 0.9,
  'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 6, 0.78, 10, 0.32],
} as const;

/** No sky, no horizon haze (used by the lighter render presets). */
export const SKY_OFF = {
  'sky-color': 'transparent',
  'horizon-color': 'transparent',
  'fog-color': 'transparent',
  'fog-ground-blend': 1,
  'atmosphere-blend': 0,
} as const;

const EMPTY_FC = { type: 'FeatureCollection' as const, features: [] };

/* Zoom-driven dot sizes (px). A thin cream rim keeps dots crisp over relief. */
const DOT_RADIUS = ['interpolate', ['linear'], ['zoom'], 2.5, 2.0, 4, 2.6, 6, 3.7, 9, 6.2, 12, 8.6, 15, 10.2];
const DOT_STROKE = ['interpolate', ['linear'], ['zoom'], 2.5, 0.7, 4, 0.95, 7, 1.35, 10, 1.75, 14, 2.1];

/** Default minimum zoom of each summit dot tier on the unfiltered map. */
export const DOT_TIER_MINZOOM: Record<string, number> = {
  'summits-dot-low': 9.2,
  'summits-dot-base': 6.2,
  'summits-dot-mid': 3.9,
  'summits-dot-major': 0,
};

const ELE_COLOR_EXPR = [
  'step',
  ['get', 'ele'],
  PEAK_COLORS.foothill,
  2000,
  PEAK_COLORS.low,
  3000,
  PEAK_COLORS.mid,
  4000,
  PEAK_COLORS.high,
  5000,
  PEAK_COLORS.elite,
];

const DOT_PAINT = {
  'circle-radius': DOT_RADIUS,
  'circle-color': ELE_COLOR_EXPR as any,
  'circle-opacity': 0.96,
  'circle-stroke-color': '#fbf7ee',
  'circle-stroke-opacity': 0.94,
  'circle-stroke-width': DOT_STROKE,
  'circle-pitch-alignment': 'viewport',
  'circle-pitch-scale': 'viewport',
};

export type SummitLabelTier = 'elite' | 'major' | 'minor' | 'low';

const LABEL_BASE_FILTERS: Record<SummitLabelTier, any[]> = {
  elite: ['all', ['!=', ['get', 'unnamed'], true], ['>=', ['get', 'ele'], 5000]],
  major: ['all', ['!=', ['get', 'unnamed'], true], ['>=', ['get', 'ele'], 3900], ['<', ['get', 'ele'], 5000]],
  minor: ['all', ['!=', ['get', 'unnamed'], true], ['>=', ['get', 'ele'], 2600], ['<', ['get', 'ele'], 3900]],
  low: ['all', ['!=', ['get', 'unnamed'], true], ['>=', ['get', 'ele'], 1000], ['<', ['get', 'ele'], 2600]],
};

/**
 * Label filter for a tier. When a summit is selected, hide its own regular label
 * so the bold label is not doubled, and hide labels of close neighbours so they
 * do not sit behind the selected marker.
 */
export function summitLabelFilter(
  tier: SummitLabelTier,
  selected?: { id: string; lat: number; lon: number } | null,
): any[] {
  const base = LABEL_BASE_FILTERS[tier];
  if (!selected) return base;
  return [
    'all',
    base,
    ['!=', ['get', 'id'], selected.id],
    [
      'any',
      ['>', ['abs', ['-', ['get', 'lat'], selected.lat]], 0.045],
      ['>', ['abs', ['-', ['get', 'lon'], selected.lon]], 0.075],
    ],
  ];
}

function peakCircle(id: string, extra: Record<string, any> = {}): Record<string, any> {
  return {
    id,
    type: 'circle',
    source: 'summits',
    paint: {},
    ...extra,
  };
}

/**
 * Take the OpenFreeMap Positron base and re-tune it into a warm, editorial
 * paper atlas: bone-coloured land, slate-teal water, muted ink labels, plus
 * a 3D terrain source, hillshade and four summit layers.
 */
export function buildMapStyle(): StyleSpecification {
  const style = JSON.parse(JSON.stringify(baseStyle)) as {
    sources: Record<string, any>;
    layers: Array<Record<string, any>>;
    sky?: Record<string, any>;
    [key: string]: any;
  };

  // Extra sources used by the summit atlas.
  style.sources.terrain = TERRAIN_SOURCE;
  style.sources.satellite = SATELLITE_SOURCE;
  style.sources['satellite-hd'] = SATELLITE_HD_SOURCE;
  style.sources.summits = {
    type: 'geojson',
    data: EMPTY_FC,
    tolerance: 0.5,
    buffer: 32,
    maxzoom: 14,
  };
  style.sources['selected-summit'] = {
    type: 'geojson',
    data: EMPTY_FC,
  };
  style.sources['selected-trails'] = {
    type: 'geojson',
    data: EMPTY_FC,
    tolerance: 0.4,
    buffer: 32,
    maxzoom: 14,
  };
  style.sources['focus-trail'] = {
    type: 'geojson',
    data: EMPTY_FC,
    tolerance: 0.4,
    buffer: 32,
    maxzoom: 14,
  };

  const hide = new Set([
    'highway-name-path',
    'highway-name-minor',
    'highway-name-major',
    'highway-shield-non-us',
    'highway-shield-us-interstate',
    'road_shield_us',
    'airport',
    'label_other',
    'waterway_line_label',
  ]);

  for (const layer of style.layers) {
    const id = layer.id as string;
    const paint = (layer.paint ??= {});
    const layout = (layer.layout ??= {});

    if (hide.has(id)) {
      layout.visibility = 'none';
      continue;
    }

    switch (id) {
      case 'background':
        paint['background-color'] = '#e8e4d9';
        break;
      case 'park':
        paint['fill-color'] = '#dde0cf';
        paint['fill-opacity'] = 0.7;
        break;
      case 'water':
        paint['fill-color'] = '#a9bfc4';
        break;
      case 'landcover_ice_shelf':
        paint['fill-color'] = '#f2f0e8';
        paint['fill-opacity'] = 0.86;
        break;
      case 'landcover_glacier':
        paint['fill-color'] = '#f5f2ea';
        paint['fill-opacity'] = ['interpolate', ['linear'], ['zoom'], 0, 0.9, 8, 0.72, 12, 0.5];
        break;
      case 'landuse_residential':
        paint['fill-color'] = '#e2ded3';
        paint['fill-opacity'] = ['interpolate', ['exponential', 0.6], ['zoom'], 8, 0.55, 12, 0.4];
        break;
      case 'landcover_wood':
        paint['fill-color'] = '#d5dac7';
        paint['fill-opacity'] = ['interpolate', ['linear'], ['zoom'], 8, 0, 11, 0.85];
        break;
      case 'waterway':
        paint['line-color'] = '#b4c6ca';
        break;
      case 'building':
        paint['fill-color'] = '#ded8ca';
        paint['fill-outline-color'] = '#d5cec0';
        break;
      case 'highway_path':
        paint['line-color'] = '#d0c7b5';
        paint['line-opacity'] = 0.8;
        break;
      case 'highway_minor':
        paint['line-color'] = '#dad3c4';
        break;
      case 'highway_major_casing':
        paint['line-color'] = '#cec6b6';
        break;
      case 'highway_major_inner':
        paint['line-color'] = '#f5f1e8';
        break;
      case 'highway_major_subtle':
        paint['line-color'] = 'rgba(196, 187, 170, 0.55)';
        break;
      case 'highway_motorway_casing':
        paint['line-color'] = '#c9c0af';
        break;
      case 'highway_motorway_inner':
        paint['line-color'] = ['interpolate', ['linear'], ['zoom'], 5.8, 'rgba(201, 192, 175, 0.55)', 6, '#f6f2e9'];
        break;
      case 'highway_motorway_subtle':
        paint['line-color'] = 'rgba(196, 187, 170, 0.5)';
        break;
      case 'railway':
      case 'railway_service':
      case 'railway_transit':
        paint['line-color'] = '#cec8bb';
        break;
      case 'railway_dashline':
      case 'railway_service_dashline':
      case 'railway_transit_dashline':
        paint['line-color'] = '#e9e4d9';
        break;
      case 'boundary_3':
        paint['line-color'] = '#c5beb0';
        break;
      case 'boundary_2':
        paint['line-color'] = '#a39b8b';
        paint['line-opacity'] = ['interpolate', ['linear'], ['zoom'], 0, 0.35, 4, 0.8, 8, 0.9];
        break;
      case 'boundary_disputed':
        paint['line-color'] = '#b8a998';
        break;
      case 'water_name_point_label':
      case 'water_name_line_label':
        paint['text-color'] = '#687f86';
        paint['text-halo-color'] = '#f1ede3';
        paint['text-halo-width'] = 1.4;
        break;
      case 'label_country_1':
      case 'label_country_2':
      case 'label_country_3':
        paint['text-color'] = '#3a413a';
        paint['text-halo-color'] = '#f2eee5';
        paint['text-halo-width'] = 1.5;
        paint['text-halo-blur'] = 0.7;
        layout['text-transform'] = 'uppercase';
        layout['text-letter-spacing'] = 0.16;
        break;
      case 'label_state':
        paint['text-color'] = '#7c7e72';
        paint['text-halo-color'] = '#f2eee5';
        paint['text-halo-width'] = 1.2;
        layout['text-letter-spacing'] = 0.18;
        break;
      case 'label_city':
      case 'label_city_capital':
      case 'label_town':
      case 'label_village':
        paint['text-color'] = '#4c5149';
        paint['text-halo-color'] = '#f3efe6';
        paint['text-halo-width'] = 1.2;
        paint['text-halo-blur'] = 0.5;
        break;
      default:
        break;
    }
  }

  // Satellite imagery covers the vector fills and roads but stays below the
  // place labels, trails and summit markers. It is off until the user asks for it.
  // A small grade keeps the imagery clear and close to the warm paper palette.
  const satellitePaint = {
    'raster-opacity': 1,
    'raster-fade-duration': 260,
    'raster-resampling': 'linear',
    'raster-saturation': -0.06,
    'raster-contrast': 0.05,
    'raster-brightness-min': 0.015,
    'raster-brightness-max': 1,
  };
  const satelliteLayers: Array<Record<string, any>> = [
    {
      id: SATELLITE_LAYER_ID,
      type: 'raster',
      source: 'satellite',
      layout: { visibility: 'none' },
      paint: { ...satellitePaint },
    },
    {
      id: SATELLITE_HD_LAYER_ID,
      type: 'raster',
      source: 'satellite-hd',
      layout: { visibility: 'none' },
      paint: { ...satellitePaint },
    },
  ];
  const firstLabelIndex = style.layers.findIndex((l) => l.id === 'waterway_line_label');
  if (firstLabelIndex >= 0) style.layers.splice(firstLabelIndex, 0, ...satelliteLayers);
  else style.layers.push(...satelliteLayers);

  // Coloured trails sit above roads and below labels. The GeoJSON source is
  // filled from nearby OpenFreeMap vector tiles when a summit is selected.
  const trailLayers: Array<Record<string, any>> = [
    {
      id: 'selected-trails-casing',
      type: 'line',
      source: 'selected-trails',
      minzoom: 10.5,
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#fbf7ee',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 3.0, 13, 4.6, 15, 6.4, 17, 8.4],
        'line-opacity': 0.94,
        'line-blur': 0.2,
      },
    },
    {
      id: 'selected-trails-line',
      type: 'line',
      source: 'selected-trails',
      minzoom: 10.5,
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 1.6, 13, 2.2, 14, 2.8, 16, 3.8, 18, 5.2],
        'line-opacity': 0.96,
      },
    },
    {
      id: 'focus-trail-glow',
      type: 'line',
      source: 'focus-trail',
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#1f2521',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 12.5, 13, 15.5, 16, 19.5, 18, 23.5],
        'line-opacity': 0.32,
        'line-blur': 1.6,
      },
    },
    {
      id: 'focus-trail-casing',
      type: 'line',
      source: 'focus-trail',
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#fffdf8',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 9.2, 13, 11.6, 16, 14.8, 18, 18.2],
        'line-opacity': 0.98,
        'line-blur': 0.12,
      },
    },
    {
      id: 'focus-trail-line',
      type: 'line',
      source: 'focus-trail',
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 5.4, 13, 7.2, 16, 9.4, 18, 11.8],
        'line-opacity': 1,
      },
    },
  ];
  const trailIndex = style.layers.findIndex((l) => l.id === 'water_name_point_label');
  if (trailIndex >= 0) style.layers.splice(trailIndex, 0, ...trailLayers);
  else style.layers.push(...trailLayers);

  // Hillshade sits below roads and labels so the cartography stays crisp.
  const hillshade: Record<string, any> = {
    id: HILLSHADE_LAYER_ID,
    type: 'hillshade',
    source: 'terrain',
    paint: {
      'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 0, 0.36, 4, 0.46, 9, 0.54, 13, 0.42],
      'hillshade-shadow-color': '#665b4a',
      'hillshade-highlight-color': '#fffaf1',
      'hillshade-accent-color': '#c8b18d',
      'hillshade-illumination-direction': 318,
    },
  };
  const waterwayIndex = style.layers.findIndex((l) => l.id === 'waterway');
  style.layers.splice(waterwayIndex + 1, 0, hillshade);

  // Summit dots appear in four cartographic tiers so the continent view stays
  // legible: 4,000 m+ always, 3,000 m+ from zoom 3.9, 2,000 m+ from zoom 6.2,
  // and 1,000 m+ from zoom 9.2 (slightly smaller).
  const peakLayers: Array<Record<string, any>> = [
    peakCircle('summits-dot-low', {
      minzoom: DOT_TIER_MINZOOM['summits-dot-low'],
      filter: ['<', ['get', 'ele'], 2000],
      paint: {
        ...DOT_PAINT,
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 2.5, 1.5, 5, 2.1, 9.2, 3.2, 12, 6.6, 15, 8.4],
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 2.5, 0.55, 5, 0.8, 9.2, 1.15, 12, 1.65, 15, 1.95],
      },
    }),
    peakCircle('summits-dot-base', {
      minzoom: DOT_TIER_MINZOOM['summits-dot-base'],
      filter: ['all', ['>=', ['get', 'ele'], 2000], ['<', ['get', 'ele'], 3000]],
      paint: DOT_PAINT,
    }),
    peakCircle('summits-dot-mid', {
      minzoom: DOT_TIER_MINZOOM['summits-dot-mid'],
      filter: ['all', ['>=', ['get', 'ele'], 3000], ['<', ['get', 'ele'], 4000]],
      paint: DOT_PAINT,
    }),
    peakCircle('summits-dot-major', {
      filter: ['>=', ['get', 'ele'], 4000],
      paint: DOT_PAINT,
    }),
    // The very highest summits are labelled even from the continental view.
    {
      id: 'summit-labels-elite',
      type: 'symbol',
      source: 'summits',
      minzoom: 2.8,
      filter: summitLabelFilter('elite'),
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 2.8, 10.5, 6, 12, 10, 13.5],
        'text-anchor': 'top',
        'text-offset': [0, -1.05],
        'text-max-width': 8,
        'text-padding': 5,
        'text-letter-spacing': 0.012,
        'symbol-sort-key': ['-', ['get', 'ele']],
        'symbol-placement': 'point',
      },
      paint: {
        'text-color': '#2c211b',
        'text-halo-color': '#f8f3e9',
        'text-halo-width': 1.8,
        'text-halo-blur': 0.35,
      },
    },
    // 3,900–4,999 m summits get names from zoom 4.8.
    {
      id: 'summit-labels-major',
      type: 'symbol',
      source: 'summits',
      minzoom: 4.8,
      filter: summitLabelFilter('major'),
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 4.8, 10.5, 8, 12, 12, 13.5],
        'text-anchor': 'top',
        'text-offset': [0, -0.95],
        'text-max-width': 8,
        'text-padding': 5,
        'text-letter-spacing': 0.015,
        'symbol-sort-key': ['-', ['get', 'ele']],
        'symbol-placement': 'point',
      },
      paint: {
        'text-color': '#33261f',
        'text-halo-color': '#f7f2e8',
        'text-halo-width': 1.7,
        'text-halo-blur': 0.4,
      },
    },
    // More labels join from zoom 7.6.
    {
      id: 'summit-labels-minor',
      type: 'symbol',
      source: 'summits',
      minzoom: 7.6,
      filter: summitLabelFilter('minor'),
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 7.6, 10.5, 11, 12.5, 14, 14],
        'text-anchor': 'top',
        'text-offset': [0, -1.05],
        'text-max-width': 8,
        'text-padding': 6,
        'text-letter-spacing': 0.01,
        'symbol-sort-key': ['-', ['get', 'ele']],
        'symbol-placement': 'point',
      },
      paint: {
        'text-color': '#43372e',
        'text-halo-color': '#f7f2e8',
        'text-halo-width': 1.55,
        'text-halo-blur': 0.35,
      },
    },
    // 1,000–2,599 m summits get names when zoomed in.
    {
      id: LOW_LABEL_LAYER_ID,
      type: 'symbol',
      source: 'summits',
      minzoom: LOW_LABEL_MINZOOM,
      filter: summitLabelFilter('low'),
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 10.4, 10, 13, 11.5, 15, 13],
        'text-anchor': 'top',
        'text-offset': [0, -1.05],
        'text-max-width': 8,
        'text-padding': 6,
        'text-letter-spacing': 0.01,
        'symbol-sort-key': ['-', ['get', 'ele']],
        'symbol-placement': 'point',
      },
      paint: {
        'text-color': '#54463b',
        'text-halo-color': '#f7f2e8',
        'text-halo-width': 1.45,
        'text-halo-blur': 0.35,
      },
    },
    // Selection ring, selected dot and bold label.
    {
      id: 'selected-halo',
      type: 'circle',
      source: 'selected-summit',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 12, 7, 19, 11, 28, 14, 36],
        'circle-color': 'rgba(212, 87, 43, 0.13)',
        'circle-stroke-color': 'rgba(160, 58, 28, 0.72)',
        'circle-stroke-width': 1.3,
        'circle-pitch-alignment': 'viewport',
        'circle-pitch-scale': 'viewport',
      },
    },
    {
      id: 'selected-dot',
      type: 'circle',
      source: 'selected-summit',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 4.6, 8, 7.2, 13, 9.6],
        'circle-color': ELE_COLOR_EXPR as any,
        'circle-stroke-color': '#fffaf1',
        'circle-stroke-width': 2.4,
        'circle-pitch-alignment': 'viewport',
        'circle-pitch-scale': 'viewport',
      },
    },
    {
      id: 'selected-label',
      type: 'symbol',
      source: 'selected-summit',
      filter: ['!=', ['get', 'unnamed'], true],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 3, 12.5, 8, 14, 12, 15.5],
        'text-anchor': 'bottom',
        'text-offset': [0, -2.05],
        'text-max-width': 9,
        'text-letter-spacing': 0.005,
        'text-padding': 4,
      },
      paint: {
        'text-color': '#241c17',
        'text-halo-color': '#fbf7ee',
        'text-halo-width': 2.3,
        'text-halo-blur': 0.3,
      },
    },
  ];

  style.layers.push(...peakLayers);

  // Warm atmosphere for the tilted 3D horizon.
  style.sky = { ...SKY_STYLE };

  return style as unknown as StyleSpecification;
}
