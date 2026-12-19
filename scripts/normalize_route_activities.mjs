#!/usr/bin/env node
/**
 * Move Mountain Project rock climbs out of the mountaineering category.
 *
 * Mountain Project gives many alpine rock routes the "Alpine" type together
 * with Trad, Sport, Bouldering, Top rope or Aid. The original import put every
 * route with "Alpine" under mountaineering. A route with a rock style or a
 * YDS/V grade is now a rock route. Pure snow and alpine routes stay under
 * mountaineering.
 *
 * Output: public/data/routes.json
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ROUTES_PATH = path.join(ROOT, 'public/data/routes.json');

const KIND_LABELS = {
  rock: 'Rock route',
  ice: 'Ice route',
  mixed: 'Mixed route',
  ski: 'Ski tour',
  mountaineering: 'Mountaineering route',
};

const ROCK_STYLE = /(?:^| · )(?:Trad|Sport|Bouldering|Top rope|Sport and trad|Aid)(?: · |$)/;
const ICE_STYLE = /(?:^| · )Ice(?: · |$)/;
const MIXED_STYLE = /(?:^| · )Mixed(?: · |$)/;
const ROCK_GRADE = /^(?:5\.|V\d)/i;

const packed = JSON.parse(fs.readFileSync(ROUTES_PATH, 'utf8'));
const routes = packed.routes;
const counts = { movedToRock: 0, movedToIce: 0, movedToMixed: 0, keptMountaineering: 0 };

for (const route of routes) {
  if (route.source !== 'mountainproject' || route.activity !== 'mountaineering') continue;
  const style = route.style ?? '';
  const grade = route.grade ?? '';
  let next = null;
  if (MIXED_STYLE.test(style)) next = 'mixed';
  else if (ICE_STYLE.test(style)) next = 'ice';
  else if (ROCK_STYLE.test(style) || ROCK_GRADE.test(grade)) next = 'rock';
  if (!next) {
    counts.keptMountaineering++;
    continue;
  }
  route.activity = next;
  route.kind = KIND_LABELS[next];
  if (next === 'rock') counts.movedToRock++;
  else if (next === 'ice') counts.movedToIce++;
  else if (next === 'mixed') counts.movedToMixed++;
}

fs.writeFileSync(ROUTES_PATH, JSON.stringify(packed));
console.log(JSON.stringify({ routes: routes.length, ...counts }, null, 2));
