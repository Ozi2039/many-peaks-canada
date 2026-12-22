export type SummitSource = 'osm' | 'openpeaks' | 'curated';

export interface Summit {
  /** Stable id, e.g. "osm-26863114" or "op-1234". */
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Elevation in metres. */
  ele: number;
  country: string;
  countryCode: string;
  region: string | null;
  range: string | null;
  prominence: number | null;
  volcano: boolean;
  source: SummitSource;
  osmId: number | null;
  wikidata: string | null;
  wikipedia: string | null;
}

export type ElevationBand = 'all' | 'under1000' | '1000' | '2000' | '3000' | '4000' | '5000';
export type SortMode = 'high' | 'low' | 'az' | 'near';
export type TrailStatus = 'idle' | 'loading' | 'ready' | 'error';
export type RouteActivity = 'hike' | 'rock' | 'ice' | 'mixed' | 'ski' | 'mountaineering' | 'mtb';
export type RouteSource = 'osm' | 'openbeta' | 'mountainproject' | 'fqme' | 'escaladequebec';

export interface RegionCount {
  name: string;
  count: number;
}

export interface RouteGradeOption {
  value: string;
  label: string;
  count: number;
  group: string;
}

export interface NearbyTrail {
  id: string;
  name: string;
  kind: string;
  color: string;
  /** Route type: hiking trail, rock/ice climb, ski tour, mountain bike route, or mountaineering route. */
  activity: RouteActivity;
  /** Where the route data came from. */
  source: RouteSource;
  /** Grade or difficulty label from the source, e.g. 5.10a, WI4, or Alpine hike. */
  grade: string | null;
  /** Original source grade details, such as commitment, protection, or mixed component. */
  gradeDetails?: string | null;
  /** External page for the route. */
  url: string | null;
  /** Province or region for standalone route cards. */
  region?: string | null;
  /** Name of the nearest peak or crag, used when the summit is not in the atlas. */
  peakName?: string | null;
  /** True when the route has line geometry that can be drawn and walked. */
  hasGeometry: boolean;
  /** Point location for routes without line geometry, as [lon, lat]. */
  point: [number, number] | null;
  /** Route image from the source, when one exists. */
  imageUrl: string | null;
  imageCredit: string | null;
  imageSourceUrl: string | null;
  distanceKm: number;
  lengthKm: number;
  count: number;
  unnamed: boolean;
  wayIds: string[];
  /** True when the trail reaches the summit (within 250 m). */
  reachesSummit: boolean;
  /** Closest point on the trail to the summit, as [lon, lat]. */
  nearest: [number, number] | null;
  /** Bounding box as [minLon, minLat, maxLon, maxLat]. */
  bbox: [number, number, number, number] | null;
  surface: string | null;
  foot: string | null;
  bicycle: string | null;
  horse: string | null;
  official: boolean | null;
  network: string | null;
  /** Route reference, e.g. a trail number. */
  ref: string | null;
  /** Hiking difficulty from the OSM sac_scale tag. */
  difficulty: string | null;
  /** Distance to the nearest road in km, or null when no road is within 1 km. Omitted on local trails. */
  roadAccessKm?: number | null;
  /** Route description from OpenStreetMap, when mapped. */
  description?: string | null;
  /** Access tag from OpenStreetMap, e.g. private or permit. */
  access?: string | null;
  /** True when the route is one-way. */
  oneway?: boolean;
  /** Climbing or ski style, e.g. Sport · Multi-pitch. */
  style?: string | null;
  /** Number of pitches for a climbing route. */
  pitches?: number | null;
  /** Where a filled grade came from, e.g. Mountain Project. */
  gradeSource?: string | null;
  gradeSourceUrl?: string | null;
  /** Mountain Project page for this route, when one is known. */
  mountainProjectUrl?: string | null;
  /** Mountain Project star rating on a 5-star scale, when rated. */
  rating?: number | null;
  /** FQME site page for this route, when linked. */
  fqmeUrl?: string | null;
  /** Escalade Québec topo file for this route, when linked. */
  escaladeQuebecUrl?: string | null;
  /** Route line segments as [lon, lat] pairs, used for elevation gain. */
  lines?: Array<Array<[number, number]>>;
}
