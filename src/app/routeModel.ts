import type { IndexedRoute } from '../lib/routesIndex';
import type { RouteActivity, RouteGradeOption } from '../types';
import { foldText } from '../lib/format';

export type { RouteGradeOption } from '../types';

export type RouteCounts = Record<RouteActivity | 'all', number>;

const ROUTE_GRADE_GROUP: Record<string, string> = {
  rock: 'Rock',
  ice: 'Ice',
  mixed: 'Mixed',
  ski: 'Ski',
  mountaineering: 'Alpine',
  mtb: 'MTB',
};
const ROUTE_GRADE_ORDER: Record<string, number> = { rock: 0, ice: 1, mixed: 2, ski: 3, mountaineering: 4, mtb: 5 };
const SKI_GRADE_ORDER = ['Novice', 'Easy', 'Intermediate', 'Advanced', 'Expert', 'Freeride'];
const MTB_GRADE_ORDER = ['White', 'Green', 'Blue', 'Black', 'Double black'];

function gradeLabel(grade: string): string {
  const first = grade.split(';').map((part) => part.trim()).filter(Boolean)[0] ?? grade;
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function signRank(grade: string): number {
  if (grade.endsWith('-')) return -1;
  if (grade.endsWith('+')) return 1;
  return 0;
}

function rockRank(grade: string): [number, number, number, number] {
  const yds = /^5\.(\d+)([a-d])?/i.exec(grade);
  if (yds) return [0, Number(yds[1]), yds[2] ? yds[2].toLowerCase().charCodeAt(0) - 96 : 0, signRank(grade)];
  const v = /^V(\d+)/i.exec(grade);
  if (v) return [1, Number(v[1]), 0, signRank(grade)];
  if (/^VB$/i.test(grade)) return [1, -1, 0, 0];
  return [2, 0, 0, 0];
}

function climbingRank(grade: string, prefix: string): [number, number, number] {
  const match = new RegExp(`^${prefix}(\\d+)([+-])?$`, 'i').exec(grade);
  if (!match) return [99, 0, 0];
  return [Number(match[1]), signRank(match[2] ?? grade), 0];
}

function gradeSort(activity: string, a: string, b: string): number {
  if (a === b) return 0;
  if (a === '__none__') return 1;
  if (b === '__none__') return -1;
  if (activity === 'ski') {
    return SKI_GRADE_ORDER.indexOf(a) - SKI_GRADE_ORDER.indexOf(b) || a.localeCompare(b);
  }
  if (activity === 'mtb') {
    return MTB_GRADE_ORDER.indexOf(a) - MTB_GRADE_ORDER.indexOf(b) || a.localeCompare(b);
  }
  if (activity === 'rock') {
    const ra = rockRank(a);
    const rb = rockRank(b);
    for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
    return a.localeCompare(b, undefined, { numeric: true });
  }
  if (activity === 'ice') {
    const prefix = (grade: string) => {
      const match = /^(WI|AI)/i.exec(grade);
      return match ? match[1].toUpperCase() : 'WI';
    };
    const pa = prefix(a) === 'WI' ? 0 : 1;
    const pb = prefix(b) === 'WI' ? 0 : 1;
    if (pa !== pb) return pa - pb;
    const ra = climbingRank(a, '(?:WI|AI)');
    const rb = climbingRank(b, '(?:WI|AI)');
    for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
    return a.localeCompare(b, undefined, { numeric: true });
  }
  if (activity === 'mixed') {
    const ra = climbingRank(a, 'M');
    const rb = climbingRank(b, 'M');
    for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
    return a.localeCompare(b, undefined, { numeric: true });
  }
  return a.localeCompare(b, undefined, { numeric: true });
}

/** Searchable text for every indexed route. */
export function buildRouteSearchIndex(routes: IndexedRoute[]): string[] {
  return routes.map((route) =>
    foldText(
      [
        route.name,
        route.kind,
        route.grade ?? '',
        route.gradeDetails ?? '',
        route.peakName ?? '',
        route.region ?? '',
        route.activity,
        route.style ?? '',
        route.roadAccessKm != null ? 'road access accès routier' : '',
      ].join(' '),
    ),
  );
}

export function countRoutesByActivity(routes: IndexedRoute[]): RouteCounts {
  const counts: RouteCounts = {
    all: routes.length,
    hike: 0,
    rock: 0,
    ice: 0,
    mixed: 0,
    ski: 0,
    mountaineering: 0,
    mtb: 0,
  };
  for (const route of routes) counts[route.activity]++;
  return counts;
}

/** Grade options in activity order, grouped for the grade picker. */
export function buildRouteGradeOptions(routes: IndexedRoute[], routeActivity: RouteActivity | 'all'): RouteGradeOption[] {
  const counts = new Map<string, number>();
  for (const route of routes) {
    const key = route.grade ?? '__none__';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const groups = new Map<string, string[]>();
  for (const grade of counts.keys()) {
    const activity =
      grade === '__none__'
        ? routeActivity === 'all'
          ? 'ski'
          : routeActivity
        : routes.find((route) => (route.grade ?? '__none__') === grade)?.activity ?? 'ski';
    const list = groups.get(activity) ?? [];
    list.push(grade);
    groups.set(activity, list);
  }
  const options: RouteGradeOption[] = [];
  const activities = [...groups.keys()].sort(
    (a, b) => (ROUTE_GRADE_ORDER[a] ?? 99) - (ROUTE_GRADE_ORDER[b] ?? 99),
  );
  for (const activity of activities) {
    const list = groups.get(activity)!.sort((a, b) => gradeSort(activity, a, b));
    for (const grade of list) {
      options.push({
        value: grade,
        label: grade === '__none__' ? 'No grade listed' : gradeLabel(grade),
        count: counts.get(grade) ?? 0,
        group: ROUTE_GRADE_GROUP[activity] ?? activity,
      });
    }
  }
  return options;
}

export function filterRoutesByGrade(routes: IndexedRoute[], routeGrade: string): IndexedRoute[] {
  if (routeGrade === 'all') return routes;
  if (routeGrade === '__none__') return routes.filter((route) => !route.grade);
  return routes.filter((route) => route.grade === routeGrade);
}
