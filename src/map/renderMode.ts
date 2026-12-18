/* Render quality presets. Each preset trades detail for speed so the map can
   match the phone or computer it runs on. "Auto" picks a preset from the
   device signals the browser exposes. */

export type RenderMode = 'auto' | 'high' | 'balanced' | 'lite';
export type RenderProfileId = Exclude<RenderMode, 'auto'>;

export interface RenderProfile {
  id: RenderProfileId;
  label: string;
  hint: string;
  /** Largest canvas pixel ratio this preset draws at while the camera is still. */
  maxPixelRatio: number;
  /** Canvas pixel ratio while the camera moves. Full detail returns when it stops. */
  motionPixelRatio: number;
  /** 3D terrain and tilted camera. */
  terrain: boolean;
  /** Relief shading layer. */
  hillshade: boolean;
  /** Sky and horizon haze. */
  sky: boolean;
  /** First zoom at which the 1,000–2,599 m label tier shows. */
  lowLabelMinzoom: number;
  /** Symbol fade animation length in ms. */
  fadeDuration: number;
}

export const RENDER_PROFILES: Record<RenderProfileId, RenderProfile> = {
  high: {
    id: 'high',
    label: 'High',
    hint: 'Full 3D, relief shading, every label',
    maxPixelRatio: 2,
    motionPixelRatio: 1.5,
    terrain: true,
    hillshade: true,
    sky: true,
    lowLabelMinzoom: 10.4,
    fadeDuration: 240,
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    hint: '3D terrain, fewer labels, less detail',
    maxPixelRatio: 1.5,
    motionPixelRatio: 1,
    terrain: true,
    hillshade: true,
    sky: false,
    lowLabelMinzoom: 11.6,
    fadeDuration: 140,
  },
  lite: {
    id: 'lite',
    label: 'Lite',
    hint: 'Flat map, no relief shading, fastest',
    maxPixelRatio: 1,
    motionPixelRatio: 1,
    terrain: false,
    hillshade: false,
    sky: false,
    lowLabelMinzoom: 24,
    fadeDuration: 0,
  },
};

export const RENDER_MODE_OPTIONS: RenderMode[] = ['auto', 'high', 'balanced', 'lite'];

const STORAGE_KEY = 'manypeaks-canada.render-mode';

export function readRenderMode(): RenderMode {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'auto' || saved === 'high' || saved === 'balanced' || saved === 'lite') return saved;
  } catch {
    /* Storage may be blocked in private mode. */
  }
  return 'auto';
}

export function saveRenderMode(mode: RenderMode) {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* Storage may be blocked in private mode. */
  }
}

type DeviceNavigator = Navigator & {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
};

/** Pick a preset from core count, memory, touch input and screen density. */
export function detectRenderProfile(): RenderProfileId {
  if (typeof window === 'undefined') return 'balanced';
  const nav = navigator as DeviceNavigator;
  const cores = nav.hardwareConcurrency || 4;
  const memory = nav.deviceMemory ?? (cores >= 8 ? 8 : 4);
  const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const dpr = window.devicePixelRatio || 1;

  if (nav.connection?.saveData || cores <= 2 || memory <= 2) return 'lite';

  if (touch) {
    // Phones and tablets: 3D is heavy on the GPU and the battery.
    return cores >= 8 && memory >= 8 && dpr <= 2.5 ? 'high' : 'balanced';
  }

  if (cores >= 8 && memory >= 8) return 'high';
  if (cores >= 4 && memory >= 4) return 'balanced';
  return 'lite';
}
