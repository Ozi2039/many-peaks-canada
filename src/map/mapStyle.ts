import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import type { Theme } from '../lib/theme';
import baseStyle from './baseStyle.json';

export const PEAK_COLORS = {
  lowland: '#9aa985', // under 1,000 m
  foothill: '#d2a273', // 1,000–1,999 m
  low: '#c07a4f', // 2,000–2,999 m
  mid: '#d4572b', // 3,000–3,999 m
  high: '#ad381b', // 4,000–4,999 m
  elite: '#3f1d15', // 5,000 m and above
} as const;

/* On the dark map the highest band becomes the lightest ember so it stays
   visible against the charcoal land. */
export const PEAK_COLORS_DARK = {
  lowland: '#a8bd9d',
  foothill: '#d9b38c',
  low: '#d98b5c',
  mid: '#e86a3d',
  high: '#f04e2a',
  elite: '#ffc9ad',
} as const;

export function peakColors(theme: Theme) {
  return theme === 'dark' ? PEAK_COLORS_DARK : PEAK_COLORS;
}

export function elevationLegend(theme: Theme) {
  const colors = peakColors(theme);
  return [
    { label: 'Under 1,000 m', color: colors.lowland },
    { label: '1,000–1,999 m', color: colors.foothill },
    { label: '2,000–2,999 m', color: colors.low },
    { label: '3,000–3,999 m', color: colors.mid },
    { label: '4,000–4,999 m', color: colors.high },
    { label: '5,000 m +', color: colors.elite },
  ];
}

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

export const ROUTE_ACTIVITY_LABELS: Record<string, string> = {
  hike: 'Hiking',
  rock: 'Rock climbing',
  ice: 'Ice climbing',
  mixed: 'Mixed climbing',
  ski: 'Backcountry skiing',
  mountaineering: 'Mountaineering',
  mtb: 'Mountain biking',
};

export const ROUTE_KIND_LABELS: Record<string, string> = {
  rock: 'Rock route',
  ice: 'Ice route',
  mixed: 'Mixed route',
  ski: 'Ski tour',
  mountaineering: 'Mountaineering route',
  mtb: 'Mountain bike route',
};

export const ROUTE_COLORS: Record<string, string> = {
  rock: '#c026d3',
  ice: '#0ea5e9',
  mixed: '#0f766e',
  ski: '#2563eb',
  mountaineering: '#b91c1c',
  mtb: '#16a34a',
};

export const SKI_STATUS_COLORS = {
  open: '#2e9e5b',
  closed: '#b65a4e',
  unknown: '#9ca3af',
} as const;

export const STATION_RUN_LAYER_IDS = ['station-runs-casing', 'station-runs-line', 'station-runs-unknown'];
export const STATION_FOCUS_LAYER_IDS = ['station-run-focus-casing', 'station-run-focus-line'];

export const ALL_ROUTE_LAYER_IDS = ['all-routes-point'];

export const SELECTED_TRAIL_LAYER_IDS = [
  'selected-trails-casing',
  'selected-trails-line',
  'selected-route-point-halo',
  'selected-route-point',
];

export const FOCUS_ROUTE_LAYER_IDS = [
  'focus-route-area-fill',
  'focus-route-area-outline',
  'focus-route-descent-casing',
  'focus-route-descent-line',
  'focus-route-casing',
  'focus-route-line',
  'focus-route-point-halo',
  'focus-route-point',
  'focus-route-label',
];

export const FOCUS_TRAIL_LAYER_IDS = [
  'focus-trail-glow',
  'focus-trail-casing',
  'focus-trail-line',
  'focus-trail-point-halo',
  'focus-trail-point',
  'trail-walk-casing',
  'trail-walk-line',
  'trail-walker-halo',
  'trail-walker-dot',
];

export const TRAIL_LAYER_IDS = [
  ...SELECTED_TRAIL_LAYER_IDS,
  ...FOCUS_ROUTE_LAYER_IDS,
  ...FOCUS_TRAIL_LAYER_IDS,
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

/** Dusk atmosphere for the dark map. */
export const SKY_STYLE_DARK = {
  'sky-color': '#1a2321',
  'sky-horizon-blend': 0.68,
  'horizon-color': '#3a332b',
  'horizon-fog-blend': 0.62,
  'fog-color': '#1a1f1c',
  'fog-ground-blend': 0.9,
  'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 6, 0.78, 10, 0.32],
} as const;

export function skyStyleFor(theme: Theme) {
  return theme === 'dark' ? { ...SKY_STYLE_DARK } : { ...SKY_STYLE };
}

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

type BasePalette = Record<string, any> & { extra: Record<string, Record<string, any>> };

const BASE_PALETTES: Record<Theme, BasePalette> = {
  light: {
    background: '#e8e4d9',
    park: '#dde0cf',
    parkOpacity: 0.7,
    water: '#a9bfc4',
    iceShelf: '#f2f0e8',
    iceShelfOpacity: 0.86,
    glacier: '#f5f2ea',
    glacierOpacity: ['interpolate', ['linear'], ['zoom'], 0, 0.9, 8, 0.72, 12, 0.5],
    residential: '#e2ded3',
    residentialOpacity: ['interpolate', ['exponential', 0.6], ['zoom'], 8, 0.55, 12, 0.4],
    wood: '#d5dac7',
    woodOpacity: ['interpolate', ['linear'], ['zoom'], 8, 0, 11, 0.85],
    waterway: '#b4c6ca',
    building: '#ded8ca',
    buildingOutline: '#d5cec0',
    path: '#d0c7b5',
    pathOpacity: 0.8,
    minor: '#dad3c4',
    majorCasing: '#cec6b6',
    majorInner: '#f5f1e8',
    majorSubtle: 'rgba(196, 187, 170, 0.55)',
    motorwayCasing: '#c9c0af',
    motorwayInner: ['interpolate', ['linear'], ['zoom'], 5.8, 'rgba(201, 192, 175, 0.55)', 6, '#f6f2e9'],
    motorwaySubtle: 'rgba(196, 187, 170, 0.5)',
    railway: '#cec8bb',
    railwayDash: '#e9e4d9',
    boundary3: '#c5beb0',
    boundary2: '#a39b8b',
    boundary2Opacity: ['interpolate', ['linear'], ['zoom'], 0, 0.35, 4, 0.8, 8, 0.9],
    boundaryDisputed: '#b8a998',
    waterLabel: '#687f86',
    waterLabelHalo: '#f1ede3',
    waterLabelHaloWidth: 1.4,
    countryLabel: '#3a413a',
    countryHalo: '#f2eee5',
    countryHaloWidth: 1.5,
    countryHaloBlur: 0.7,
    stateLabel: '#7c7e72',
    stateHalo: '#f2eee5',
    stateHaloWidth: 1.2,
    cityLabel: '#4c5149',
    cityHalo: '#f3efe6',
    cityHaloWidth: 1.2,
    cityHaloBlur: 0.5,
    hillshadeExaggeration: ['interpolate', ['linear'], ['zoom'], 0, 0.36, 4, 0.46, 9, 0.54, 13, 0.42],
    hillshadeShadow: '#665b4a',
    hillshadeHighlight: '#fffaf1',
    hillshadeAccent: '#c8b18d',
    dotStroke: '#fbf7ee',
    dotStrokeOpacity: 0.94,
    labelElite: '#2c211b',
    labelEliteHalo: '#f8f3e9',
    labelMajor: '#33261f',
    labelMinor: '#43372e',
    labelLow: '#54463b',
    labelHalo: '#f7f2e8',
    selectedHaloFill: 'rgba(212, 87, 43, 0.13)',
    selectedHaloStroke: 'rgba(160, 58, 28, 0.72)',
    selectedDotStroke: '#fffaf1',
    selectedLabel: '#241c17',
    selectedLabelHalo: '#fbf7ee',
    extra: {
      tunnel_motorway_casing: { 'line-color': 'rgb(213, 213, 213)' },
      tunnel_motorway_inner: { 'line-color': 'rgb(234,234,234)' },
      'aeroway-taxiway': { 'line-color': 'hsl(0,0%,88%)' },
      'aeroway-runway-casing': { 'line-color': 'hsl(0,0%,88%)' },
      'aeroway-area': { 'fill-color': 'rgba(255, 255, 255, 1)' },
      'aeroway-runway': { 'line-color': 'rgba(255, 255, 255, 1)' },
      road_area_pier: { 'fill-color': 'rgb(242,243,240)' },
      road_pier: { 'line-color': 'rgb(242,243,240)' },
      highway_motorway_bridge_casing: { 'line-color': 'rgb(213, 213, 213)' },
      highway_motorway_bridge_inner: {
        'line-color': ['interpolate', ['linear'], ['zoom'], 5.8, 'hsla(0,0%,85%,0.53)', 6, '#fff'],
      },
    },
  },
  dark: {
    background: '#121713',
    park: '#1a241d',
    parkOpacity: 0.7,
    water: '#1b2f36',
    iceShelf: '#2f3936',
    iceShelfOpacity: 0.8,
    glacier: '#3a4541',
    glacierOpacity: ['interpolate', ['linear'], ['zoom'], 0, 0.85, 8, 0.68, 12, 0.5],
    residential: '#1a201c',
    residentialOpacity: ['interpolate', ['exponential', 0.6], ['zoom'], 8, 0.55, 12, 0.4],
    wood: '#152119',
    woodOpacity: ['interpolate', ['linear'], ['zoom'], 8, 0, 11, 0.85],
    waterway: '#2a4248',
    building: '#1c221e',
    buildingOutline: '#242c26',
    path: '#2f3831',
    pathOpacity: 0.8,
    minor: '#2a322c',
    majorCasing: '#2b342d',
    majorInner: '#3b453d',
    majorSubtle: 'rgba(104, 116, 106, 0.42)',
    motorwayCasing: '#2c352e',
    motorwayInner: ['interpolate', ['linear'], ['zoom'], 5.8, 'rgba(104, 116, 106, 0.42)', 6, '#4b564e'],
    motorwaySubtle: 'rgba(104, 116, 106, 0.38)',
    railway: '#2b332d',
    railwayDash: '#1b211d',
    boundary3: '#303a33',
    boundary2: '#4d584f',
    boundary2Opacity: ['interpolate', ['linear'], ['zoom'], 0, 0.3, 4, 0.7, 8, 0.82],
    boundaryDisputed: '#5b5147',
    waterLabel: '#7fa0a8',
    waterLabelHalo: '#121713',
    waterLabelHaloWidth: 1.4,
    countryLabel: '#c9c6b8',
    countryHalo: '#121713',
    countryHaloWidth: 1.5,
    countryHaloBlur: 0.7,
    stateLabel: '#8f9488',
    stateHalo: '#121713',
    stateHaloWidth: 1.2,
    cityLabel: '#a9aa9d',
    cityHalo: '#121713',
    cityHaloWidth: 1.2,
    cityHaloBlur: 0.5,
    hillshadeExaggeration: ['interpolate', ['linear'], ['zoom'], 0, 0.4, 4, 0.5, 9, 0.58, 13, 0.46],
    hillshadeShadow: '#050807',
    hillshadeHighlight: '#5f6c62',
    hillshadeAccent: '#2b3a31',
    dotStroke: '#121713',
    dotStrokeOpacity: 0.9,
    labelElite: '#f3efe4',
    labelEliteHalo: '#121713',
    labelMajor: '#e7e2d6',
    labelMinor: '#d3cfc2',
    labelLow: '#bdb9ac',
    labelHalo: '#121713',
    selectedHaloFill: 'rgba(226, 104, 60, 0.18)',
    selectedHaloStroke: 'rgba(240, 138, 95, 0.82)',
    selectedDotStroke: '#121713',
    selectedLabel: '#f7f3e8',
    selectedLabelHalo: '#121713',
    extra: {
      tunnel_motorway_casing: { 'line-color': '#1b211d' },
      tunnel_motorway_inner: { 'line-color': '#2a322c' },
      'aeroway-taxiway': { 'line-color': '#232a25' },
      'aeroway-runway-casing': { 'line-color': '#232a25' },
      'aeroway-area': { 'fill-color': '#1e241f' },
      'aeroway-runway': { 'line-color': '#343d36' },
      road_area_pier: { 'fill-color': '#1a201c' },
      road_pier: { 'line-color': '#1a201c' },
      highway_motorway_bridge_casing: { 'line-color': '#2c352e' },
      highway_motorway_bridge_inner: {
        'line-color': ['interpolate', ['linear'], ['zoom'], 5.8, 'rgba(104, 116, 106, 0.42)', 6, '#4b564e'],
      },
    },
  },
};

function eleColorExpr(theme: Theme) {
  const colors = peakColors(theme);
  return [
    'step',
    ['get', 'ele'],
    colors.lowland,
    1000,
    colors.foothill,
    2000,
    colors.low,
    3000,
    colors.mid,
    4000,
    colors.high,
    5000,
    colors.elite,
  ];
}

function dotPaint(theme: Theme) {
  const t = BASE_PALETTES[theme];
  return {
    'circle-radius': DOT_RADIUS,
    'circle-color': eleColorExpr(theme) as any,
    'circle-opacity': 0.96,
    'circle-stroke-color': t.dotStroke,
    'circle-stroke-opacity': t.dotStrokeOpacity,
    'circle-stroke-width': DOT_STROKE,
    'circle-pitch-alignment': 'viewport',
    'circle-pitch-scale': 'viewport',
  };
}

function hillshadePaint(theme: Theme) {
  const t = BASE_PALETTES[theme];
  return {
    'hillshade-exaggeration': t.hillshadeExaggeration,
    'hillshade-shadow-color': t.hillshadeShadow,
    'hillshade-highlight-color': t.hillshadeHighlight,
    'hillshade-accent-color': t.hillshadeAccent,
    'hillshade-illumination-direction': 318,
  };
}

function basePaint(id: string, theme: Theme): Record<string, any> | null {
  const t = BASE_PALETTES[theme];
  switch (id) {
    case 'background':
      return { 'background-color': t.background };
    case 'park':
      return { 'fill-color': t.park, 'fill-opacity': t.parkOpacity };
    case 'water':
      return { 'fill-color': t.water };
    case 'landcover_ice_shelf':
      return { 'fill-color': t.iceShelf, 'fill-opacity': t.iceShelfOpacity };
    case 'landcover_glacier':
      return { 'fill-color': t.glacier, 'fill-opacity': t.glacierOpacity };
    case 'landuse_residential':
      return { 'fill-color': t.residential, 'fill-opacity': t.residentialOpacity };
    case 'landcover_wood':
      return { 'fill-color': t.wood, 'fill-opacity': t.woodOpacity };
    case 'waterway':
      return { 'line-color': t.waterway };
    case 'building':
      return { 'fill-color': t.building, 'fill-outline-color': t.buildingOutline };
    case 'highway_path':
      return { 'line-color': t.path, 'line-opacity': t.pathOpacity };
    case 'highway_minor':
      return { 'line-color': t.minor };
    case 'highway_major_casing':
      return { 'line-color': t.majorCasing };
    case 'highway_major_inner':
      return { 'line-color': t.majorInner };
    case 'highway_major_subtle':
      return { 'line-color': t.majorSubtle };
    case 'highway_motorway_casing':
      return { 'line-color': t.motorwayCasing };
    case 'highway_motorway_inner':
      return { 'line-color': t.motorwayInner };
    case 'highway_motorway_subtle':
      return { 'line-color': t.motorwaySubtle };
    case 'railway':
    case 'railway_service':
    case 'railway_transit':
      return { 'line-color': t.railway };
    case 'railway_dashline':
    case 'railway_service_dashline':
    case 'railway_transit_dashline':
      return { 'line-color': t.railwayDash };
    case 'boundary_3':
      return { 'line-color': t.boundary3 };
    case 'boundary_2':
      return { 'line-color': t.boundary2, 'line-opacity': t.boundary2Opacity };
    case 'boundary_disputed':
      return { 'line-color': t.boundaryDisputed };
    case 'water_name_point_label':
    case 'water_name_line_label':
      return {
        'text-color': t.waterLabel,
        'text-halo-color': t.waterLabelHalo,
        'text-halo-width': t.waterLabelHaloWidth,
      };
    case 'label_country_1':
    case 'label_country_2':
    case 'label_country_3':
      return {
        'text-color': t.countryLabel,
        'text-halo-color': t.countryHalo,
        'text-halo-width': t.countryHaloWidth,
        'text-halo-blur': t.countryHaloBlur,
      };
    case 'label_state':
      return {
        'text-color': t.stateLabel,
        'text-halo-color': t.stateHalo,
        'text-halo-width': t.stateHaloWidth,
      };
    case 'label_city':
    case 'label_city_capital':
    case 'label_town':
    case 'label_village':
      return {
        'text-color': t.cityLabel,
        'text-halo-color': t.cityHalo,
        'text-halo-width': t.cityHaloWidth,
        'text-halo-blur': t.cityHaloBlur,
      };
    default:
      return t.extra[id] ?? null;
  }
}

export type SummitLabelTier = 'elite' | 'major' | 'minor' | 'low';

const LABEL_BASE_FILTERS: Record<SummitLabelTier, any[]> = {
  elite: ['all', ['!=', ['get', 'unnamed'], true], ['>=', ['get', 'ele'], 5000]],
  major: ['all', ['!=', ['get', 'unnamed'], true], ['>=', ['get', 'ele'], 3900], ['<', ['get', 'ele'], 5000]],
  minor: ['all', ['!=', ['get', 'unnamed'], true], ['>=', ['get', 'ele'], 2600], ['<', ['get', 'ele'], 3900]],
  low: ['all', ['!=', ['get', 'unnamed'], true], ['<', ['get', 'ele'], 2600]],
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

function labelPaint(tier: SummitLabelTier, theme: Theme) {
  const t = BASE_PALETTES[theme];
  switch (tier) {
    case 'elite':
      return {
        'text-color': t.labelElite,
        'text-halo-color': t.labelEliteHalo,
        'text-halo-width': 1.8,
        'text-halo-blur': 0.35,
      };
    case 'major':
      return {
        'text-color': t.labelMajor,
        'text-halo-color': t.labelHalo,
        'text-halo-width': 1.7,
        'text-halo-blur': 0.4,
      };
    case 'minor':
      return {
        'text-color': t.labelMinor,
        'text-halo-color': t.labelHalo,
        'text-halo-width': 1.55,
        'text-halo-blur': 0.35,
      };
    case 'low':
      return {
        'text-color': t.labelLow,
        'text-halo-color': t.labelHalo,
        'text-halo-width': 1.45,
        'text-halo-blur': 0.35,
      };
  }
}

function selectedHaloPaint(theme: Theme) {
  const t = BASE_PALETTES[theme];
  return {
    'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 12, 7, 19, 11, 28, 14, 36],
    'circle-color': t.selectedHaloFill,
    'circle-stroke-color': t.selectedHaloStroke,
    'circle-stroke-width': 1.3,
    'circle-pitch-alignment': 'viewport',
    'circle-pitch-scale': 'viewport',
  };
}

function selectedDotPaint(theme: Theme) {
  const t = BASE_PALETTES[theme];
  return {
    'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 4.6, 8, 7.2, 13, 9.6],
    'circle-color': eleColorExpr(theme) as any,
    'circle-stroke-color': t.selectedDotStroke,
    'circle-stroke-width': 2.4,
    'circle-pitch-alignment': 'viewport',
    'circle-pitch-scale': 'viewport',
  };
}

function selectedLabelPaint(theme: Theme) {
  const t = BASE_PALETTES[theme];
  return {
    'text-color': t.selectedLabel,
    'text-halo-color': t.selectedLabelHalo,
    'text-halo-width': 2.3,
    'text-halo-blur': 0.3,
  };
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
export function buildMapStyle(theme: Theme = 'light'): StyleSpecification {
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
  style.sources['all-routes'] = {
    type: 'geojson',
    data: EMPTY_FC,
    tolerance: 0.4,
    buffer: 32,
    maxzoom: 14,
  };
  style.sources['selected-trails'] = {
    type: 'geojson',
    data: EMPTY_FC,
    tolerance: 0.4,
    buffer: 32,
    maxzoom: 14,
  };
  style.sources['selected-route-points'] = {
    type: 'geojson',
    data: EMPTY_FC,
    tolerance: 0.4,
    buffer: 32,
    maxzoom: 14,
  };
  style.sources['focus-route'] = {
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
  style.sources['station-runs'] = {
    type: 'geojson',
    data: EMPTY_FC,
    tolerance: 0.4,
    buffer: 32,
    maxzoom: 14,
  };
  style.sources['station-run-focus'] = {
    type: 'geojson',
    data: EMPTY_FC,
    tolerance: 0.4,
    buffer: 32,
    maxzoom: 14,
  };
  style.sources['trail-walk'] = {
    type: 'geojson',
    data: EMPTY_FC,
    tolerance: 0.25,
    buffer: 32,
    maxzoom: 14,
  };
  style.sources['user-location'] = {
    type: 'geojson',
    data: EMPTY_FC,
    tolerance: 0.25,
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

    const themed = basePaint(id, theme);
    if (themed) Object.assign(paint, themed);

    switch (id) {
      case 'label_country_1':
      case 'label_country_2':
      case 'label_country_3':
        layout['text-transform'] = 'uppercase';
        layout['text-letter-spacing'] = 0.16;
        break;
      case 'label_state':
        layout['text-letter-spacing'] = 0.18;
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
  // All indexed routes are drawn as coloured points by default so every route
  // type can be read from the map without selecting a summit or route.
  const trailLayers: Array<Record<string, any>> = [
    {
      id: 'all-routes-point',
      type: 'circle',
      source: 'all-routes',
      layout: { visibility: 'visible' },
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 2.4, 6, 3.5, 9, 4.8, 12, 6.2, 15, 7.8],
        'circle-color': [
          'match',
          ['get', 'activity'],
          'rock',
          ROUTE_COLORS.rock,
          'ice',
          ROUTE_COLORS.ice,
          'mixed',
          ROUTE_COLORS.mixed,
          'ski',
          ROUTE_COLORS.ski,
          'mountaineering',
          ROUTE_COLORS.mountaineering,
          'mtb',
          ROUTE_COLORS.mtb,
          '#6b7280',
        ],
        'circle-opacity': 0.95,
        'circle-stroke-color': theme === 'dark' ? '#121713' : '#fbf7ee',
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 3, 0.8, 9, 1.2, 15, 1.8],
        'circle-stroke-opacity': 0.9,
        'circle-pitch-alignment': 'viewport',
        'circle-pitch-scale': 'viewport',
      },
    },
    {
      id: 'station-runs-casing',
      type: 'line',
      source: 'station-runs',
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': theme === 'dark' ? '#121713' : '#fffdf8',
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 4.2, 12, 6.2, 16, 9.2],
        'line-opacity': 0.9,
        'line-blur': 0.12,
      },
    },
    {
      id: 'station-runs-line',
      type: 'line',
      source: 'station-runs',
      filter: ['!=', ['get', 'status'], 'unknown'],
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': [
          'match',
          ['get', 'status'],
          'open',
          SKI_STATUS_COLORS.open,
          'closed',
          SKI_STATUS_COLORS.closed,
          SKI_STATUS_COLORS.unknown,
        ],
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2.6, 12, 4.2, 16, 6.4],
        'line-opacity': 0.97,
      },
    },
    {
      id: 'station-runs-unknown',
      type: 'line',
      source: 'station-runs',
      filter: ['==', ['get', 'status'], 'unknown'],
      layout: { visibility: 'none', 'line-join': 'round' },
      paint: {
        'line-color': SKI_STATUS_COLORS.unknown,
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.8, 12, 3.0, 16, 4.2],
        'line-opacity': 0.78,
        'line-dasharray': [1.5, 1.4],
      },
    },
    {
      id: 'station-run-focus-casing',
      type: 'line',
      source: 'station-run-focus',
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': theme === 'dark' ? '#121713' : '#fffdf8',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 7.5, 14, 10.5, 18, 14],
        'line-opacity': 0.96,
        'line-blur': 0.1,
      },
    },
    {
      id: 'station-run-focus-line',
      type: 'line',
      source: 'station-run-focus',
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#ff8a1f',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 4.2, 14, 6.6, 18, 9],
        'line-opacity': 1,
      },
    },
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
      id: 'selected-route-point-halo',
      type: 'circle',
      source: 'selected-route-points',
      minzoom: 10.5,
      layout: { visibility: 'none' },
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10.5, 7.5, 14, 10, 18, 12.5],
        'circle-color': '#fffdf8',
        'circle-opacity': 0.94,
        'circle-pitch-alignment': 'viewport',
        'circle-pitch-scale': 'viewport',
      },
    },
    {
      id: 'selected-route-point',
      type: 'circle',
      source: 'selected-route-points',
      minzoom: 10.5,
      layout: { visibility: 'none' },
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10.5, 4.8, 14, 6.6, 18, 8.4],
        'circle-color': ['get', 'color'],
        'circle-opacity': 1,
        'circle-stroke-color': '#1f2521',
        'circle-stroke-width': 1.4,
        'circle-stroke-opacity': 0.8,
        'circle-pitch-alignment': 'viewport',
        'circle-pitch-scale': 'viewport',
      },
    },
    {
      id: 'focus-route-area-fill',
      type: 'fill',
      source: 'focus-route',
      filter: ['==', ['get', 'kind'], 'area'],
      layout: { visibility: 'none' },
      paint: {
        'fill-color': ['coalesce', ['get', 'color'], '#2563eb'],
        'fill-opacity': 0.16,
      },
    },
    {
      id: 'focus-route-area-outline',
      type: 'line',
      source: 'focus-route',
      filter: ['==', ['get', 'kind'], 'area'],
      layout: { visibility: 'none', 'line-join': 'round' },
      paint: {
        'line-color': ['coalesce', ['get', 'color'], '#2563eb'],
        'line-width': 1.4,
        'line-opacity': 0.72,
        'line-dasharray': [2.2, 1.6],
      },
    },
    {
      id: 'focus-route-descent-casing',
      type: 'line',
      source: 'focus-route',
      filter: ['==', ['get', 'kind'], 'descent'],
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#fffdf8',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 5.4, 13, 7.4, 16, 9.4, 18, 11.4],
        'line-opacity': 0.9,
        'line-blur': 0.1,
      },
    },
    {
      id: 'focus-route-descent-line',
      type: 'line',
      source: 'focus-route',
      filter: ['==', ['get', 'kind'], 'descent'],
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#ff8a1f',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 2.8, 13, 4.1, 16, 5.6, 18, 7.0],
        'line-opacity': 0.98,
        'line-dasharray': [1.8, 1.2],
      },
    },
    {
      id: 'focus-route-casing',
      type: 'line',
      source: 'focus-route',
      filter: ['==', ['get', 'kind'], 'route'],
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#fffdf8',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 8.8, 13, 11.2, 16, 14.2, 18, 17.6],
        'line-opacity': 0.98,
        'line-blur': 0.12,
      },
    },
    {
      id: 'focus-route-line',
      type: 'line',
      source: 'focus-route',
      filter: ['==', ['get', 'kind'], 'route'],
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['coalesce', ['get', 'color'], '#2563eb'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 5.0, 13, 6.8, 16, 9.0, 18, 11.4],
        'line-opacity': 1,
      },
    },
    {
      id: 'focus-route-point-halo',
      type: 'circle',
      source: 'focus-route',
      filter: ['==', ['get', 'kind'], 'point'],
      layout: { visibility: 'none' },
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10.5, 11, 14, 15, 18, 19],
        'circle-color': '#fffdf8',
        'circle-opacity': 0.94,
        'circle-pitch-alignment': 'viewport',
        'circle-pitch-scale': 'viewport',
      },
    },
    {
      id: 'focus-route-point',
      type: 'circle',
      source: 'focus-route',
      filter: ['==', ['get', 'kind'], 'point'],
      layout: { visibility: 'none' },
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10.5, 6.6, 14, 9.4, 18, 12],
        'circle-color': ['coalesce', ['get', 'color'], '#2563eb'],
        'circle-opacity': 1,
        'circle-stroke-color': '#1f2521',
        'circle-stroke-width': 1.8,
        'circle-stroke-opacity': 0.85,
        'circle-pitch-alignment': 'viewport',
        'circle-pitch-scale': 'viewport',
      },
    },
    {
      id: 'focus-route-label',
      type: 'symbol',
      source: 'focus-route',
      filter: ['==', ['get', 'kind'], 'point'],
      layout: {
        visibility: 'none',
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 10.5, 11, 14, 13, 18, 15],
        'text-anchor': 'bottom',
        'text-offset': [0, -1.6],
        'text-max-width': 9,
        'text-padding': 4,
      },
      paint: selectedLabelPaint(theme),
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
    {
      id: 'focus-trail-point-halo',
      type: 'circle',
      source: 'focus-trail',
      filter: ['==', ['geometry-type'], 'Point'],
      layout: { visibility: 'none' },
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10.5, 11, 14, 15, 18, 19],
        'circle-color': '#fffdf8',
        'circle-opacity': 0.94,
        'circle-pitch-alignment': 'viewport',
        'circle-pitch-scale': 'viewport',
      },
    },
    {
      id: 'focus-trail-point',
      type: 'circle',
      source: 'focus-trail',
      filter: ['==', ['geometry-type'], 'Point'],
      layout: { visibility: 'none' },
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10.5, 6.6, 14, 9.4, 18, 12],
        'circle-color': ['coalesce', ['get', 'color'], '#2563eb'],
        'circle-opacity': 1,
        'circle-stroke-color': '#1f2521',
        'circle-stroke-width': 1.8,
        'circle-stroke-opacity': 0.85,
        'circle-pitch-alignment': 'viewport',
        'circle-pitch-scale': 'viewport',
      },
    },
    {
      id: 'trail-walk-casing',
      type: 'line',
      source: 'trail-walk',
      filter: ['==', ['geometry-type'], 'LineString'],
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#fffdf8',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 11.2, 13, 14.2, 16, 18.4, 18, 22.4],
        'line-opacity': 0.98,
        'line-blur': 0.12,
      },
    },
    {
      id: 'trail-walk-line',
      type: 'line',
      source: 'trail-walk',
      filter: ['==', ['geometry-type'], 'LineString'],
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 7.4, 13, 9.8, 16, 12.6, 18, 16.0],
        'line-opacity': 1,
      },
    },
    {
      id: 'trail-walker-halo',
      type: 'circle',
      source: 'trail-walk',
      filter: ['==', ['geometry-type'], 'Point'],
      layout: { visibility: 'none' },
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10.5, 11, 14, 15, 18, 19],
        'circle-color': '#fffdf8',
        'circle-opacity': 0.94,
        'circle-pitch-alignment': 'viewport',
        'circle-pitch-scale': 'viewport',
      },
    },
    {
      id: 'trail-walker-dot',
      type: 'circle',
      source: 'trail-walk',
      filter: ['==', ['geometry-type'], 'Point'],
      layout: { visibility: 'none' },
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10.5, 6.2, 14, 8.2, 18, 10.4],
        'circle-color': '#ff5e1f',
        'circle-opacity': 1,
        'circle-stroke-color': '#1f2521',
        'circle-stroke-width': 1.8,
        'circle-stroke-opacity': 0.85,
        'circle-pitch-alignment': 'viewport',
        'circle-pitch-scale': 'viewport',
      },
    },
  ];
  const trailIndex = style.layers.findIndex((l) => l.id === 'water_name_point_label');
  if (trailIndex >= 0) style.layers.splice(trailIndex, 0, ...trailLayers);
  else style.layers.push(...trailLayers);

  // Live GPS dot for navigation mode. The source is empty when navigation is off.
  const userLocationLayers: Array<Record<string, any>> = [
    {
      id: 'user-location-halo',
      type: 'circle',
      source: 'user-location',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 11, 14, 15, 18, 19],
        'circle-color': '#fffdf8',
        'circle-opacity': 0.95,
        'circle-pitch-alignment': 'viewport',
        'circle-pitch-scale': 'viewport',
      },
    },
    {
      id: 'user-location-dot',
      type: 'circle',
      source: 'user-location',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 7, 14, 9.2, 18, 11.2],
        'circle-color': '#2f7fe0',
        'circle-opacity': 1,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
        'circle-stroke-opacity': 1,
        'circle-pitch-alignment': 'viewport',
        'circle-pitch-scale': 'viewport',
      },
    },
  ];
  style.layers.push(...userLocationLayers);

  // Hillshade sits below roads and labels so the cartography stays crisp.
  const hillshade: Record<string, any> = {
    id: HILLSHADE_LAYER_ID,
    type: 'hillshade',
    source: 'terrain',
    paint: hillshadePaint(theme),
  };
  const waterwayIndex = style.layers.findIndex((l) => l.id === 'waterway');
  style.layers.splice(waterwayIndex + 1, 0, hillshade);

  // Summit dots appear in four cartographic tiers so the continent view stays
  // legible: 4,000 m+ always, 3,000 m+ from zoom 3.9, 2,000 m+ from zoom 6.2,
  // and lower summits from zoom 9.2 (slightly smaller).
  const dot = dotPaint(theme);
  const peakLayers: Array<Record<string, any>> = [
    peakCircle('summits-dot-low', {
      minzoom: DOT_TIER_MINZOOM['summits-dot-low'],
      filter: ['<', ['get', 'ele'], 2000],
      paint: {
        ...dot,
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 2.5, 1.5, 5, 2.1, 9.2, 3.2, 12, 6.6, 15, 8.4],
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 2.5, 0.55, 5, 0.8, 9.2, 1.15, 12, 1.65, 15, 1.95],
      },
    }),
    peakCircle('summits-dot-base', {
      minzoom: DOT_TIER_MINZOOM['summits-dot-base'],
      filter: ['all', ['>=', ['get', 'ele'], 2000], ['<', ['get', 'ele'], 3000]],
      paint: dot,
    }),
    peakCircle('summits-dot-mid', {
      minzoom: DOT_TIER_MINZOOM['summits-dot-mid'],
      filter: ['all', ['>=', ['get', 'ele'], 3000], ['<', ['get', 'ele'], 4000]],
      paint: dot,
    }),
    peakCircle('summits-dot-major', {
      filter: ['>=', ['get', 'ele'], 4000],
      paint: dot,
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
      paint: labelPaint('elite', theme),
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
      paint: labelPaint('major', theme),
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
      paint: labelPaint('minor', theme),
    },
    // Summits below 2,600 m get names when zoomed in.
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
      paint: labelPaint('low', theme),
    },
    // Selection ring, selected dot and bold label.
    {
      id: 'selected-halo',
      type: 'circle',
      source: 'selected-summit',
      paint: selectedHaloPaint(theme),
    },
    {
      id: 'selected-dot',
      type: 'circle',
      source: 'selected-summit',
      paint: selectedDotPaint(theme),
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
      paint: selectedLabelPaint(theme),
    },
  ];

  style.layers.push(...peakLayers);

  // Warm atmosphere for the tilted 3D horizon.
  style.sky = skyStyleFor(theme);

  return style as unknown as StyleSpecification;
}

/** Update the existing map layers when the user switches theme. */
export function applyMapTheme(map: MapLibreMap, theme: Theme) {
  const layers = map.getStyle().layers ?? [];
  for (const layer of layers) {
    const paint = basePaint(layer.id, theme);
    if (!paint) continue;
    for (const [name, value] of Object.entries(paint)) {
      map.setPaintProperty(layer.id, name as any, value);
    }
  }

  if (map.getLayer(HILLSHADE_LAYER_ID)) {
    const paint = hillshadePaint(theme);
    for (const [name, value] of Object.entries(paint)) {
      map.setPaintProperty(HILLSHADE_LAYER_ID, name as any, value);
    }
  }

  const dot = dotPaint(theme);
  for (const id of ['summits-dot-low', 'summits-dot-base', 'summits-dot-mid', 'summits-dot-major']) {
    if (!map.getLayer(id)) continue;
    map.setPaintProperty(id, 'circle-color', dot['circle-color']);
    map.setPaintProperty(id, 'circle-stroke-color', dot['circle-stroke-color']);
    map.setPaintProperty(id, 'circle-stroke-opacity', dot['circle-stroke-opacity']);
  }
  if (map.getLayer('all-routes-point')) {
    map.setPaintProperty('all-routes-point', 'circle-stroke-color', theme === 'dark' ? '#121713' : '#fbf7ee');
  }
  for (const id of ['station-runs-casing', 'station-run-focus-casing']) {
    if (map.getLayer(id)) {
      map.setPaintProperty(id, 'line-color', theme === 'dark' ? '#121713' : '#fffdf8');
    }
  }

  const tiers: Array<[string, SummitLabelTier]> = [
    ['summit-labels-elite', 'elite'],
    ['summit-labels-major', 'major'],
    ['summit-labels-minor', 'minor'],
    [LOW_LABEL_LAYER_ID, 'low'],
  ];
  for (const [id, tier] of tiers) {
    if (!map.getLayer(id)) continue;
    const paint = labelPaint(tier, theme);
    for (const [name, value] of Object.entries(paint)) {
      map.setPaintProperty(id, name as any, value);
    }
  }

  if (map.getLayer('selected-halo')) {
    const paint = selectedHaloPaint(theme);
    map.setPaintProperty('selected-halo', 'circle-color', paint['circle-color']);
    map.setPaintProperty('selected-halo', 'circle-stroke-color', paint['circle-stroke-color']);
  }
  if (map.getLayer('selected-dot')) {
    const paint = selectedDotPaint(theme);
    map.setPaintProperty('selected-dot', 'circle-color', paint['circle-color']);
    map.setPaintProperty('selected-dot', 'circle-stroke-color', paint['circle-stroke-color']);
  }
  if (map.getLayer('selected-label')) {
    const paint = selectedLabelPaint(theme);
    for (const [name, value] of Object.entries(paint)) {
      map.setPaintProperty('selected-label', name as any, value);
    }
  }
}
