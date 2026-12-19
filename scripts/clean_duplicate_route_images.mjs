#!/usr/bin/env node
/**
 * Remove route pictures that are shared by more than one route.
 *
 * Mountain Project sometimes gives several route pages the same thumbnail
 * (for example an area topo or crag photo). Showing that same picture on many
 * route cards is confusing, so a picture is kept only when exactly one route
 * uses it.
 *
 * Outputs: public/data/routes.json, public/data/route-images.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const ROUTES_PATH = path.join(ROOT, 'public/data/routes.json');
const ROUTE_IMAGES_PATH = path.join(ROOT, 'public/data/route-images.json');

/** Use the Mountain Project photo id so URL size or cache differences still match. */
export function routeImageKey(url) {
  const value = typeof url === 'string' ? url.trim() : '';
  if (!value) return null;
  const match = value.match(/\/(?:climb|photo)\/(\d+)/i);
  if (match) return `mountainproject:${match[1]}`;
  return value.replace(/[?#].*$/, '');
}

function clearRouteImage(route) {
  const hadImage =
    route.imageUrl != null || route.imageCredit != null || route.imageSourceUrl != null;
  delete route.imageUrl;
  delete route.imageCredit;
  delete route.imageSourceUrl;
  return hadImage;
}

/**
 * Remove shared pictures from route entries and from the local route-image index.
 * Each store counts its own route ids, so the same route counted in both stores
 * is never treated as two routes.
 */
export function cleanDuplicateRouteImages(routes, images = null) {
  const routeGroups = new Map();
  for (const route of routes) {
    const key = routeImageKey(route.imageUrl);
    if (!key) continue;
    if (!routeGroups.has(key)) routeGroups.set(key, []);
    routeGroups.get(key).push(route);
  }

  const duplicateKeys = new Set();
  let routesWithImageCleared = 0;
  for (const [key, group] of routeGroups) {
    if (group.length < 2) continue;
    duplicateKeys.add(key);
    for (const route of group) {
      if (clearRouteImage(route)) routesWithImageCleared++;
    }
  }

  let indexEntriesWithImageCleared = 0;
  if (images && typeof images === 'object') {
    const indexGroups = new Map();
    for (const [id, entry] of Object.entries(images)) {
      const key = routeImageKey(entry?.u);
      if (!key) continue;
      if (!indexGroups.has(key)) indexGroups.set(key, []);
      indexGroups.get(key).push([id, entry]);
    }
    for (const [key, group] of indexGroups) {
      if (group.length > 1) duplicateKeys.add(key);
    }
    for (const [key, group] of indexGroups) {
      if (!duplicateKeys.has(key)) continue;
      for (const [id, entry] of group) {
        delete entry.u;
        delete entry.c;
        delete entry.s;
        indexEntriesWithImageCleared++;
        if (Object.keys(entry).length === 0) delete images[id];
      }
    }
  }

  return {
    duplicatePhotoGroups: duplicateKeys.size,
    routesWithImageCleared,
    indexEntriesWithImageCleared,
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const packed = JSON.parse(fs.readFileSync(ROUTES_PATH, 'utf8'));
  const imagePack = JSON.parse(fs.readFileSync(ROUTE_IMAGES_PATH, 'utf8'));
  const routes = packed.routes ?? [];
  const images = imagePack.images ?? {};
  const routesWithImageBefore = routes.filter((route) => route.imageUrl).length;
  const indexImagesBefore = Object.values(images).filter((entry) => entry?.u).length;
  const indexEntriesBefore = Object.keys(images).length;

  const result = cleanDuplicateRouteImages(routes, images);

  const routesWithImageAfter = routes.filter((route) => route.imageUrl).length;
  const indexImagesAfter = Object.values(images).filter((entry) => entry?.u).length;
  const indexEntriesAfter = Object.keys(images).length;

  const writeAtomic = (filePath, text) => {
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, filePath);
  };
  writeAtomic(ROUTES_PATH, JSON.stringify({ ...packed, routes }));
  writeAtomic(ROUTE_IMAGES_PATH, JSON.stringify({ ...imagePack, v: 4, images }));

  console.log(
    JSON.stringify(
      {
        ...result,
        routes: routes.length,
        routesWithImageBefore,
        routesWithImageAfter,
        indexEntriesBefore,
        indexEntriesAfter,
        indexImagesBefore,
        indexImagesAfter,
        routesFileBytes: fs.statSync(ROUTES_PATH).size,
        routeImagesFileBytes: fs.statSync(ROUTE_IMAGES_PATH).size,
      },
      null,
      2,
    ),
  );
}
