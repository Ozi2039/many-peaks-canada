// MapLibre's worker is a standalone module. Copy it untouched into /public so
// the browser loads it as a plain worker instead of Vite's HMR-wrapped module.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(root, 'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs');
const destDir = resolve(root, 'public');
const dest = resolve(destDir, 'maplibre-gl-worker.mjs');

mkdirSync(destDir, { recursive: true });
copyFileSync(src, dest);
console.log('Synced MapLibre worker → public/maplibre-gl-worker.mjs');
