"""
Normalize climbing grades for rock, ice, and mixed routes.

The source topos mix several scales in one grade string (for example
"II, 4, M5 R" or "WI4 M4 PG13"). This script keeps one clear difficulty grade
per route and moves the other details to gradeDetails so the route card can
show them in the description panel.

Usage:
  python3 scripts/normalize_climbing_grades.py           # dry run
  python3 scripts/normalize_climbing_grades.py --write   # update routes.json
"""
import json
import os
import re
import sys
from collections import Counter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ROUTES_FILE = os.path.join(ROOT, 'public/data/routes.json')

ROMAN_RE = re.compile(r'(?<![A-Za-z])(?:I{1,3}|IV|V|VI{0,3})(?![A-Za-z])')
EXTRA_MARK_RE = re.compile(
    r'(?:\bM\s*\d|\bWI\b|\bAI\b|5\.\d|\b[RCX]P?13?\b|\bPG\s*13\b|'
    r'\b[ARC]\d|\bP\d|/|[-–—]|à|\bou\b|\bmod\.|\bsteep\b|\beasy\b|\bsnow\b)',
    re.I,
)
YDS_BASE_RANGE_RE = re.compile(
    r'5\.(\d{1,2})([a-dA-D])?([+-])?\s*/\s*5\.(\d{1,2})([a-dA-D])?([+-])?',
    re.I,
)
YDS_LETTER_RANGE_RE = re.compile(
    r'5\.(\d{1,2})([a-dA-D])?\s*/\s*([a-dA-D])([+-])?',
    re.I,
)
YDS_RE = re.compile(r'5\.(\d{1,2})([a-dA-D])?([+-])?', re.I)
V_RANGE_RE = re.compile(r'\bV\s*(\d{1,2})\s*[-–—/]\s*(?:V\s*)?(\d{1,2})([+-])?', re.I)
V_RE = re.compile(r'\bV[-\s]*(?:(easy)|([Bb])|(\d{1,2})([+-])?)(?![A-Za-z0-9])', re.I)
FR_RANGE_RE = re.compile(r'\b(\d[abc])([+-])?\s*/\s*(\d[abc])([+-])?\b', re.I)
FR_RE = re.compile(r'\b(\d[abc])([+-])?\b', re.I)
AID_RE = re.compile(r'\b([AC])\s*(\d{1,2})([+-])?\b', re.I)
ALPINE_GRADE_RE = re.compile(r'^(?:F|PD|AD|D|TD|ED)\s*[+-]?(?:\s*\d)?$', re.I)
SNOW_GRADE_RE = re.compile(r'^(?:easy|mod\.?|moderate|steep)\s+snow(?:\s+[A-Z0-9]+)?$', re.I)
FR_TO_YDS = {
    '6a': '5.10a', '6a+': '5.10b', '6b': '5.10c', '6b+': '5.10d',
    '6c': '5.11a', '6c+': '5.11b', '7a': '5.11c', '7a+': '5.11d',
    '7b': '5.12a', '7b+': '5.12b', '7c': '5.12c', '7c+': '5.12d',
    '8a': '5.13b', '8a+': '5.13c', '8b': '5.13d', '8b+': '5.14a',
    '8c': '5.14b', '8c+': '5.14c', '9a': '5.14d', '9a+': '5.15a',
    '9b': '5.15b', '9b+': '5.15c', '9c': '5.15d',
}
FR_ORDER = list(FR_TO_YDS)
M_RANGE_RE = re.compile(r'\bM\s*(\d{1,2})([+-])?\s*(?:[-–—/]|à|\ba\b|to)\s*(?:M\s*)?(\d{1,2})([+-])?', re.I)
M_RE = re.compile(r'\bM\s*(\d{1,2})([+-])?', re.I)
PREFIX_RANGE_RE = re.compile(
    r'\b(WI|AI)\s*(\d{1,2})([+-])?\s*(?:[-–—/]|à|\ba\b|to)\s*(?:WI|AI)?\s*(\d{1,2})([+-])?',
    re.I,
)
PREFIX_RE = re.compile(r'\b(WI|AI)\s*(\d{1,2})([+-])?', re.I)
BARE_RANGE_RE = re.compile(
    r'(?<![A-Za-z0-9.])([1-7])([+-])?\s*(?:[-–—/]|à|\ba\b|\bou\b|to)\s*([1-7])([+-])?(?![A-Za-z0-9.])',
    re.I,
)
BARE_RE = re.compile(r'(?<![A-Za-z0-9.])([1-7])([+-])?(?![A-Za-z0-9.])')


def _clean_space(value):
    return re.sub(r'\s+', ' ', str(value or '').replace('\u00a0', ' ')).strip()


def _has_extra_detail(raw, canonical):
    if raw == canonical:
        return False
    if ROMAN_RE.search(raw):
        return True
    return bool(EXTRA_MARK_RE.search(raw))


def _plus(value):
    return '+' if value == '+' else ''


def _normalize_rock(raw):
    text = _clean_space(raw)
    if not text:
        return None

    match = YDS_BASE_RANGE_RE.search(text)
    if match:
        first = (int(match.group(1)), (match.group(2) or '').lower(), _plus(match.group(3)))
        second = (int(match.group(4)), (match.group(5) or '').lower(), _plus(match.group(6)))
        base, letter, sign = max(first, second)
        if base < 10:
            letter = ''
        return f'5.{base}{letter}{sign}'

    match = YDS_LETTER_RANGE_RE.search(text)
    if match:
        base = int(match.group(1))
        first_letter = (match.group(2) or '').lower()
        second_letter = (match.group(3) or '').lower()
        sign = _plus(match.group(4))
        letter = max(first_letter, second_letter)
        if base < 10:
            letter = ''
        return f'5.{base}{letter}{sign}'

    match = YDS_RE.search(text)
    if match:
        base = int(match.group(1))
        letter = (match.group(2) or '').lower()
        sign = _plus(match.group(3))
        if base < 10:
            letter = ''
        return f'5.{base}{letter}{sign}'

    match = V_RANGE_RE.search(text)
    if match:
        value = max(int(match.group(1)), int(match.group(2)))
        return f'V{value}{_plus(match.group(3))}'

    match = V_RE.search(text)
    if match:
        if match.group(1):
            return 'VB'
        if match.group(2):
            return 'V' + match.group(2).upper()
        return f'V{int(match.group(3))}{_plus(match.group(4))}'

    match = FR_RANGE_RE.search(text)
    if match:
        first = match.group(1).lower() + _plus(match.group(2))
        second = match.group(3).lower() + _plus(match.group(4))
        first_idx = FR_ORDER.index(first) if first in FR_ORDER else -1
        second_idx = FR_ORDER.index(second) if second in FR_ORDER else -1
        top = second if second_idx >= first_idx else first
        return FR_TO_YDS.get(top, top)

    match = FR_RE.search(text)
    if match:
        key = match.group(1).lower() + _plus(match.group(2))
        return FR_TO_YDS.get(key, key)

    match = AID_RE.search(text)
    if match:
        return f'{match.group(1).upper()}{int(match.group(2))}{_plus(match.group(3))}'

    low = text.lower()
    if low.startswith('easy 5th'):
        return '5.0'
    if re.match(r'5th\b', low):
        return '5.5'
    if re.match(r'4th\b', low):
        return '4th'
    if re.match(r'3rd\b', low):
        return '3rd'
    if low in ('mod. snow', 'mod snow'):
        return 'Mod. Snow'
    if low.startswith('easy snow'):
        return 'Easy Snow'
    return text


def _normalize_mixed(raw):
    text = _clean_space(raw)
    values = []
    for match in M_RANGE_RE.finditer(text):
        n1 = int(match.group(1))
        n2 = int(match.group(3))
        sign = '+' if n1 > n2 and match.group(2) == '+' or n1 == n2 and (match.group(2) == '+' or match.group(4) == '+') else ''
        if n2 > n1:
            sign = _plus(match.group(4))
        values.append((n2 if n2 >= n1 else n1, sign))
    remaining = M_RANGE_RE.sub(' ', text)
    for match in M_RE.finditer(remaining):
        values.append((int(match.group(1)), _plus(match.group(2))))
    if not values:
        return None
    top = max(values, key=lambda item: (item[0], item[1] == '+'))
    return f'M{top[0]}{top[1]}'


def _normalize_ice_prefix(raw):
    text = _clean_space(raw)
    values = []
    for match in PREFIX_RANGE_RE.finditer(text):
        prefix = match.group(1).upper()
        n1 = int(match.group(2))
        n2 = int(match.group(4))
        if n2 >= n1:
            values.append((n2, _plus(match.group(5)), prefix))
        else:
            values.append((n1, _plus(match.group(3)), prefix))
    remaining = PREFIX_RANGE_RE.sub(' ', text)
    for match in PREFIX_RE.finditer(remaining):
        values.append((int(match.group(2)), _plus(match.group(3)), match.group(1).upper()))
    if not values:
        return None
    # Prefer water ice notation over alpine ice when both appear.
    top = max(values, key=lambda item: (item[1] == '+', item[0], item[2] == 'WI'))
    return f'{top[2]}{top[0]}{top[1]}'


def _normalize_bare_ice(raw):
    text = _clean_space(raw)
    # Remove other grading scales before looking for a bare ice number (1-7).
    cleaned = PREFIX_RANGE_RE.sub(' ', text)
    cleaned = PREFIX_RE.sub(' ', cleaned)
    cleaned = M_RANGE_RE.sub(' ', cleaned)
    cleaned = M_RE.sub(' ', cleaned)
    cleaned = YDS_BASE_RANGE_RE.sub(' ', cleaned)
    cleaned = YDS_LETTER_RANGE_RE.sub(' ', cleaned)
    cleaned = YDS_RE.sub(' ', cleaned)
    cleaned = re.sub(r'\bP\s*\d+\b', ' ', cleaned, flags=re.I)
    cleaned = re.sub(r'\b[AC]\s*\d{1,2}(?:[+-])?\b', ' ', cleaned, flags=re.I)
    cleaned = re.sub(r'\bV\s*(?:\d{1,2}|B|easy)\b', ' ', cleaned, flags=re.I)
    cleaned = ROMAN_RE.sub(' ', cleaned)
    cleaned = re.sub(r'\b([1-7])([RX])\b', r'\1 \2', cleaned)
    values = []
    for match in BARE_RANGE_RE.finditer(cleaned):
        n1 = int(match.group(1))
        n2 = int(match.group(3))
        if n2 >= n1:
            sign = _plus(match.group(4))
            if n2 == n1 and match.group(2) == '+':
                sign = '+'
            values.append((n2, sign))
        else:
            values.append((n1, _plus(match.group(2))))
    remaining = BARE_RANGE_RE.sub(' ', cleaned)
    for match in BARE_RE.finditer(remaining):
        values.append((int(match.group(1)), _plus(match.group(2))))
    if not values:
        return None
    top = max(values, key=lambda item: (item[0], item[1] == '+'))
    return f'WI{top[0]}{top[1]}'


def normalize_climbing_grade(activity, raw_grade):
    """Return (activity, canonical_grade, grade_details) for one route."""
    raw = _clean_space(raw_grade)
    if activity not in ('rock', 'ice', 'mixed') or not raw:
        return activity, (raw or None), None

    if activity == 'rock':
        if ALPINE_GRADE_RE.match(raw) or SNOW_GRADE_RE.match(raw):
            return 'mountaineering', raw, None
        if AID_RE.fullmatch(raw):
            # Aid grades are not YDS or boulder grades. Keep them in the description.
            return 'rock', None, raw
        canonical = _normalize_rock(raw)
        if canonical is None:
            return 'rock', None, raw
        details = raw if _has_extra_detail(raw, canonical) else None
        if not details and FR_RE.search(raw) and canonical != raw:
            details = raw
        return 'rock', canonical, details

    if activity == 'mixed':
        canonical = _normalize_mixed(raw)
        if canonical:
            details = raw if _has_extra_detail(raw, canonical) else None
            return 'mixed', canonical, details
        rock = _normalize_rock(raw)
        if rock:
            details = raw if _has_extra_detail(raw, rock) else None
            return 'rock', rock, details
        ice = _normalize_ice_prefix(raw)
        if ice:
            details = raw if _has_extra_detail(raw, ice) else None
            return 'ice', ice, details
        return activity, None, raw

    # Original activity is ice.
    ice = _normalize_ice_prefix(raw)
    if not ice:
        ice = _normalize_bare_ice(raw)
    if ice:
        details = raw if _has_extra_detail(raw, ice) else None
        return 'ice', ice, details

    mixed = _normalize_mixed(raw)
    if mixed:
        details = raw if _has_extra_detail(raw, mixed) else None
        return 'mixed', mixed, details

    rock = _normalize_rock(raw)
    if rock and (YDS_RE.search(raw) or V_RE.search(raw) or re.search(r'\b(?:3rd|4th|5th|easy 5th|mod\.?\s*snow)\b', raw, re.I)):
        details = raw if _has_extra_detail(raw, rock) else None
        return 'rock', rock, details

    return activity, None, raw


def normalize_routes(routes):
    changed = Counter()
    grade_changes = Counter()
    activity_changes = Counter()
    details_added = 0
    examples = []
    for route in routes:
        activity = route.get('activity')
        if activity not in ('rock', 'ice', 'mixed'):
            continue
        raw = route.get('grade')
        if not raw:
            continue
        new_activity, new_grade, details = normalize_climbing_grade(activity, raw)
        if new_activity != activity:
            activity_changes[(activity, new_activity)] += 1
            route['activity'] = new_activity
            kind = route.get('kind') or ''
            if kind in ('Rock route', 'Ice route', 'Mixed route', 'Mountaineering route', ''):
                route['kind'] = {
                    'rock': 'Rock route',
                    'ice': 'Ice route',
                    'mixed': 'Mixed route',
                    'mountaineering': 'Mountaineering route',
                }[new_activity]
            changed['activity'] += 1
        if new_grade != raw:
            grade_changes[(activity, raw, new_grade)] += 1
            route['grade'] = new_grade
            changed['grade'] += 1
        if details:
            existing_details = route.get('gradeDetails')
            if existing_details and details == raw and raw.lower() in existing_details.lower():
                details = existing_details
            if route.get('gradeDetails') != details:
                route['gradeDetails'] = details
                details_added += 1
                changed['details'] += 1
        elif new_grade != raw or not route.get('gradeDetails'):
            if 'gradeDetails' in route:
                route.pop('gradeDetails', None)
                changed['details'] += 1
        if new_grade is None and 'grade' in route:
            route['grade'] = None
        if len(examples) < 30 and (new_activity != activity or new_grade != raw):
            examples.append((route.get('name'), activity, raw, new_activity, new_grade, details))
    return changed, grade_changes, activity_changes, details_added, examples


def main():
    write = '--write' in sys.argv
    data = json.load(open(ROUTES_FILE))
    routes = data['routes']
    before = {
        act: Counter(r.get('grade') for r in routes if r.get('activity') == act)
        for act in ('rock', 'ice', 'mixed')
    }
    changed, grade_changes, activity_changes, details_added, examples = normalize_routes(routes)
    after = {
        act: Counter(r.get('grade') for r in routes if r.get('activity') == act)
        for act in ('rock', 'ice', 'mixed')
    }
    print('Route objects changed:', dict(changed))
    print('Activity changes:', dict(activity_changes))
    print('Grade values changed:', sum(v for v in grade_changes.values()), 'unique mappings:', len(grade_changes))
    print('Grade details added/updated:', details_added)
    for act in ('rock', 'ice', 'mixed'):
        print(f'{act}: {len(before[act])} -> {len(after[act])} unique grades, {sum(after[act].values())} routes')
        print('  ', ', '.join(f'{g or "None"}={n}' for g, n in after[act].most_common(40)))
    print('\nExamples:')
    for row in examples:
        print('  ', row)
    if write:
        data['routes'] = routes
        json.dump(data, open(ROUTES_FILE, 'w'), ensure_ascii=False, separators=(',', ':'))
        print('\nWROTE', ROUTES_FILE)
    else:
        print('\nDry run only. Add --write to update routes.json.')


if __name__ == '__main__':
    main()
