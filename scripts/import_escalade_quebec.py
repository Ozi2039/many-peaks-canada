"""
Import ice and rock routes from Escalade Québec topos into public/data/routes.json.

Two-step workflow (kept for reproducibility):
  1. Topo PDFs are cached in /tmp/eqpdfs and their text in /tmp/eqtext.
     /tmp/eq-topos.json lists the topo title and URL for each file.
     /tmp/fqme-sync.json supplies FQME site names and coordinates.
  2. Run `python3 scripts/import_escalade_quebec.py` for a dry-run preview,
     or `python3 scripts/import_escalade_quebec.py --write` to update routes.json
     and render cover thumbnails into public/data/escalade-quebec/.
"""
import hashlib
import json
import math
import os
import re
import sys
import unicodedata
from collections import Counter, defaultdict

from normalize_climbing_grades import normalize_climbing_grade

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
TEXT_DIR = '/tmp/eqtext'
PDF_DIR = '/tmp/eqpdfs'
TOPO_INDEX = '/tmp/eq-topos.json'
FQME_SYNC = '/tmp/fqme-sync.json'
ROUTES_FILE = os.path.join(ROOT, 'public/data/routes.json')
PEAKS_FILE = os.path.join(ROOT, 'public/data/peaks.json')
IMAGE_DIR = os.path.join(ROOT, 'public/data/escalade-quebec')
IMAGE_URL_PREFIX = 'data/escalade-quebec'

try:
    sys.path.insert(0, '/tmp/pylib')
    import pypdfium2 as pdfium  # type: ignore
except Exception:
    pdfium = None

SKIP_DOCS = {
    'Montagne_du_Coq_DEC2019_Eng.pdf',
    'lac_Long_2021_EN.pdf',
    'OrfordBlocs2018.pdf',
    'Stonebleau_MtWright.pdf',
    'Topo_St-Mathieu_Bloc.pdf',
    'Le_Vieux_Stoneham.pdf',
    'topo_lescasinos.pdf',
    'Sainte-Catherine_mai2021.pdf',
    'Le_Commodore.pdf',
    'topo_Tite_Etoile.pdf',
    'Topo_Sanatorium.pdf',
    'St-Alban_glace.pdf',
    'topo_GrosBonnet_2016_EN.zip',
}

ICE_DOCS = {
    'AbitibiOutaouais2016.pdf', 'Anticosti2016.pdf', 'Bas-St-Laurent2025.pdf',
    'CharlevoixOuest2025.pdf', 'Charlevoix_Palissades_2025.pdf', 'ChaudiereAppalaches2016.pdf',
    'CoteNordEst2024.pdf', 'CoteNordOuest2025.pdf', 'GaspesieChicChocs2025.pdf',
    'GaspesieLaPointe2020.pdf', 'GaspesieRiveNord2025.pdf', 'Mauricie2025.pdf',
    'Quebec2014.pdf', 'Saguenay2025rivenord.pdf', 'Saguenay2025rivesud.pdf',
    'TopoRiviereNipissisFINAL.pdf', 'Chute_A_Guy_2023.pdf', 'Montagne_du_Coq_DEC2019_Fr.pdf',
    'Topo_Magic_Spot_2020.pdf', 'magic-spot-dry.pdf',
    'topoCapHiver_Folles.pdf', 'topoCapHiver_GrandMur.pdf', 'topo_lac-gouat.pdf',
    'topo_mer_de_glace22.pdf', 'topo_donnacona.pdf',
    'Legende_personnelle.pdf', 'topo_ileauxraisins_pontrouge.pdf', 'Topo_Le_Spot_Des_Bucheux.pdf',
}

# Fallback coordinates when a topo has no usable coordinates in its text.
# Regional guides get a regional centroid; local topos use their crag point.
MANUAL_ANCHORS = {
    'CharlevoixOuest2025.pdf': (47.65, -70.40, True),
    'Charlevoix_Palissades_2025.pdf': (47.8939, -69.9667, False),
    'CoteNordOuest2025.pdf': (50.18, -67.20, True),
    'GaspesieChicChocs2025.pdf': (48.95, -66.10, True),
    'Mauricie2025.pdf': (46.80, -72.80, True),
    'Quebec2014.pdf': (47.10, -71.50, True),
    'AbitibiOutaouais2016.pdf': (47.80, -78.50, True),
    'Anticosti2016.pdf': (49.50, -63.00, True),
    'Bas-St-Laurent2025.pdf': (47.80, -69.20, True),
    'CoteNordEst2024.pdf': (50.20, -66.00, True),
    'TopoRiviereNipissisFINAL.pdf': (50.35, -66.55, False),
    'Montagne_du_Coq_DEC2019_Fr.pdf': (46.1560, -75.5353, False),
    'Petit_Bonne_Topo_2019.pdf': (47.1266, -71.8764, False),
    'MontEudoreFortin.pdf': (47.7142, -70.5807, False),
    'topo_donnacona.pdf': (46.6750, -71.7400, False),
    'topo_lac-gouat.pdf': (47.06, -71.90, False),
    'Topo_Le_Spot_Des_Bucheux.pdf': (47.60, -68.80, True),
    'Topo_Magic_Spot_2020.pdf': (47.1007, -71.8889, False),
    'magic-spot-dry.pdf': (47.1007, -71.8889, False),
    'topo_mer_de_glace22.pdf': (47.05, -71.90, False),
    'topoCapHiver_Folles.pdf': (46.8054, -73.5831, False),
    'topoCapHiver_GrandMur.pdf': (46.8054, -73.5831, False),
    'topo_tawachiche_v3.pdf': (46.9815, -72.4463, False),
    'Legende_personnelle.pdf': (47.1266, -71.8764, False),
}

ROCK_GRADE_RE = re.compile(r'(?<![\d.])5\.\d{1,2}\s*[a-dA-D]?\s*[+-]?(?:\s*/\s*\d?[a-dA-D]?[+-]?)?', re.I)
ICE_GRADE_RE = re.compile(r'(?<![\w])(?:WI\s*\d{1,2}[+-]?|W\d{1,2}[+-]?|AI\s*\d{1,2}[+-]?|M\d{1,2}[+-]?|(?:I{1,3}|IV|V)(?=\b)|[2-6][+-]?(?:/[2-6][+-]?)?(?![.)]))(?![\w])', re.I)

BAD_NAME_WORDS = {
    'guide', 'cascades', 'glace', 'voies', 'mixtes', 'quebec', 'québec', 'page', 'pages',
    'secteur', 'secteurs', 'acces', 'accès', 'approche', 'descente', 'matos', 'info', 'infos',
    'attention', 'photo', 'photos', 'topo', 'topos', 'escalade', 'escaladequebec', 'fqme',
    'coordonnees', 'coordonnées', 'gps', 'parking', 'stationnement', 'camping', 'duree', 'durée',
    'orientation', 'hauteur', 'largeur', 'difficulte', 'difficulté', 'cotation', 'cotations',
    'materiel', 'matériel', 'equipement', 'équipement', 'liste', 'table', 'matieres', 'matières',
    'introduction', 'avertissement', 'remerciements', 'remarques', 'notes', 'description',
    'historique', 'regles', 'règles', 'ethique', 'éthique', 'securite', 'sécurité', 'risques',
    'avertissements', 'projet', 'projets', 'sans', 'inconnu', 'inconnue', 'nouveau', 'nouvelle',
    'variante', 'variantes', 'option', 'options', 'suite', 'fin', 'debut', 'début', 'l1', 'l2',
    'l3', 'l4', 'la', 'le', 'les', 'un', 'une', 'des', 'du', 'de', 'et', 'ou', 'en', 'sur',
    'par', 'pour', 'dans', 'avec', 'qui', 'que', 'ne', 'pas', 'plus', 'est', 'sont',
}
BAD_START_RE = re.compile(
    r'^(?:guide|secteur|secteurs|acces|accès|approche|descente|matos|info|infos|attention|photo|topo|escalade|'
    r'coordonnees|coordonnées|gps|parking|stationnement|camping|orientation|hauteur|largeur|difficulte|difficulté|'
    r'cotation|materiel|matériel|equipement|équipement|liste|introduction|avertissement|remerciements|remarques|'
    r'notes|description|historique|regles|règles|ethique|éthique|securite|sécurité|risques|projet|sans nom|inconnu|'
    r'nouveau|variante|option|l\d|fa\b|pa\b|pm\b|da\b|ouvreur|ouverteurs|grimpeurs?|grimpeuses?|niveau|style|longueur|'
    r'protection|equipé|équipé|relais|scellements|plaquettes|pitons|coinceurs|vis\b|dry\b|mixte\b|trad\b|sport\b|'
    r'boulder|bloc\b|mur\b|paroi\b|falaise\b|crag\b|site\b|carte\b|plan\b|index\b|sommaire\b|table\b|empruntez|'
    r'côtée|moyenne|plusieurs|environ|duree|durée|encore|ensuite|puis\b|départ|depart|continue\b)', re.I)

GENERIC_NAMES = {
    'projet', 'projets', 'projet vague', 'projet vague orange', 'sans nom', 'inconnu', 'inconnue',
    '???', 'xx', 'x', 'a', 'b', 'c', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11',
    '12', '13', '14', '15', '16', '17', '18', '19', '20', 'nouvelle', 'nouveau', 'a venir',
    'a venir...', 'verre', 'texte', 'photo', 'photos', 'suite', 'fin', 'variante', 'option',
    'sans nom 1', 'sans nom 2', 'sans nom 3', 'projet 1', 'projet 2', 'projet 3', 'côtée', 'cote',
    'première longueur', 'deuxième longueur', 'premiere longueur', 'deuxieme longueur',
}

STOP_WORDS = {
    'de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'a', 'au', 'aux', 'et', 'en', 'topo', 'fr', 'en',
    'voies', 'bloc', 'guide', 'final', 'abrege', 'rocher', 'escalade', 'glace', 'dry', 'site',
    'parc', 'mont', 'montagne', 'secteur', 'secteurs', 'zec', 'lac', 'cap', '2010', '2011', '2012',
    '2013', '2014', '2015', '2016', '2017', '2018', '2019', '2020', '2021', '2022', '2023', '2024',
    '2025', 'v2', 'v3', 'pdf', 'hiver', 'cap',
}


def normalize(s):
    s = unicodedata.normalize('NFD', str(s or ''))
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    s = s.replace("’", "'").replace("‘", "'").replace("`", "'")
    s = s.lower().replace('&', ' and ')
    s = re.sub(r'\bst\b', 'saint', s)
    s = re.sub(r"[^a-z0-9]+", ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


def clean_name(raw):
    s = str(raw or '').strip()
    s = re.sub(r'\s*\(?\baka\b\s*[“"«][^”"»]*[”"»]\s*\)?', '', s, flags=re.I)
    s = re.sub(r'^[\s\*•\-–—]+', '', s)
    s = re.sub(r'^#[0-9]+\s*', '', s)
    s = re.sub(r'^(?:cascade|voie|route)\s*\d+\s*:\s*', '', s, flags=re.I)
    colors = r'(?:bleu|jaune|rouge|vert|noir|blanc|orange|violet|rose|brun|gris|mauve|multicolore|arc-en-ciel)'
    s = re.sub(rf'^{colors}(?:\s+(?:fonc[ée]|p[âa]le|clair|tres?|tr[èe]s?))?(?:\s*/\s*{colors})*\s*:\s*', '', s, flags=re.I)
    s = re.sub(r'^\d{1,3}\s*[\.\-)\]]\s*', '', s)
    s = re.sub(r'^(?:L|V)\d+\s*[-:]?\s*', '', s, flags=re.I)
    s = re.sub(r'\s+\d{1,3}(?:[.,]\d+)?\s*m(?:ètres?|etres?)?\s*$', '', s, flags=re.I)
    s = re.sub(r'\s+\d+\s*(?:à|a|-)\s*$', '', s, flags=re.I)
    s = re.sub(r'\s+', ' ', s)
    s = s.strip(' ,;:-–—|')
    return s.strip()


def dedupe_norm(n):
    k = n.replace('rnr', 'rock n roll').replace('r nroll', 'rock n roll')
    k = re.sub(r'\broxane\b', 'roxanne', k)
    return k


def strip_article(n):
    return re.sub(r'^(?:le|la|les|l|un|une|des|du|de|d)\s+', '', n)


def name_keys(n):
    keys = {n}
    parts = n.split(' aka ')
    if len(parts) > 1:
        for p in parts:
            p = p.strip()
            if p:
                keys.add(p)
    return keys


def route_key(n):
    return strip_article(dedupe_norm(n))


def valid_name(name):
    n = normalize(name)
    if not n or len(name) < 2 or len(name) > 60:
        return False
    if n in GENERIC_NAMES:
        return False
    if re.fullmatch(r'\d+\s*m?', n):
        return False
    if len(n.split()) == 1 and n in BAD_NAME_WORDS:
        return False
    if re.fullmatch(r'p\d+[a-z]?-?', n) or re.fullmatch(r'variation (?:de )?depart', n):
        return False
    if re.match(r'^[A-Z][\wé-]+\s+[A-Z][\wé-]+\s+dans\b', name):
        return False
    if re.match(r'^\d+\s*m\b', n) and len(n.split()) <= 2:
        return False
    if re.search(r'[“”]', name):
        return False
    if 'sans nom' in n or n.startswith('projet'):
        return False
    if not re.search(r'[A-Za-zÀ-ÿ]', name):
        return False
    if name[0].islower() and not re.match(r"^(?:l|d|j|qu|c|n|s|m|t)'", name, re.I) and not re.match(r'^l[’\']', name):
        return False
    if name.startswith(('«', '"', '(', '-', '–', '—', '*', '[')):
        return False
    if name.count('(') != name.count(')') or name.count('[') != name.count(']'):
        return False
    if any(x in name for x in ('«', '»', '"', ';')):
        return False
    if name.endswith(('(', ',', ':', '–', '—', '-', '[')):
        return False
    words = [w for w in re.findall(r"[A-Za-zÀ-ÿ0-9’'\-]+", name) if len(w) >= 2]
    if len(words) < 1:
        return False
    if len(words) > 9 or len(name) > 60:
        return False
    if BAD_START_RE.search(name):
        return False
    low = name.lower()
    if re.match(
        r"^(?:sur|monter|passer|grimper|environ|depuis|prendre|suivre|aller|continuer|traverser|sortir|rejoindre|"
        r"afin|pour|avec|dans|plutôt|difficile|raconte|gentleman|elle|dernier|minimal|côté|pitch|rue|tension|peu|"
        r"intéressante|passe|working|yesterday|veins|first|easiest|minimal|on the|note\b|après|deuxième|seconde|"
        r"une fois|le départ|la voie|l’approche|accès|approche|itinéraire|voici|ligne|coulée|paroi|falaise|mur\b|"
        r"site\b|secteur\b|région\b|saison\b|hiver\b|cette\b|ce\b|ces\b|son\b|sa\b|ses\b|leur\b|leurs\b|notre\b|"
        r"votre\b|tout\b|tous\b|toute\b|toutes\b|deux\b|trois\b|quatre\b|cinq\b|six\b|sept\b|huit\b|neuf\b|dix\b|"
        r"cent\b|mille\b|quelques\b|plusieurs\b|beaucoup\b|très\b|trop\b|assez\b|bien\b|bon\b|belle\b|beau\b|jolie\b|"
        r"joli\b|superbe\b|magnifique\b|grosse\b|gros\b|petite\b|petit\b|grande\b|grand\b|nouvelle\b|nouveau\b|"
        r"ancienne\b|ancien\b|première\b|premier\b|dernière\b|même\b|autre\b|autres\b|chaque\b|environ\b|vers\b|"
        r"entre\b|sous\b|sans\b|selon\b|loin\b|près\b|autour\b|face\b|devant\b|derrière\b|dessus\b|dessous\b|gauche\b|"
        r"droite\b|haut\b|bas\b)\b", low):
        if len(words) >= 3 or low.startswith(('approche', 'itinéraire', 'voici', 'cette', 'dans ', 'sur ', 'avec ', 'pour ')):
            return False
    if re.search(r'[.!?]\s+', name) or name.count(',') >= 3 or name.endswith('.'):
        return False
    if '...' in name or '…' in name:
        return False
    if re.search(r'\b(?:longueur|pitch|plaquettes?|scellements?|pitons|bolts?|relais|empruntez|combiner)\b', n):
        return False
    if len(words) >= 3 and re.search(r'\b(?:court|offre|grimpeur|grimpeuse|celui|passe|entre|environ|comprend)\b', n):
        return False
    if re.search(r'\b(?:m|mm|cm|km|mètres?|metres?|plaquettes?|scellements?|pitons?|bolts?|relais|longueur|epaules|épaules)\b', n) and len(words) > 4:
        return False
    if n == 'la mer de glace':
        return True
    bad = sum(1 for w in words if normalize(w) in BAD_NAME_WORDS)
    if bad >= max(2, len(words) * 0.65):
        return False
    return True


def normalize_grade(g):
    g = re.sub(r'\s+', ' ', str(g or '')).strip(' ,;:|')
    g = re.sub(r'^[–—-]+\s*', '', g)
    g = re.sub(r'\s*,\s*', ', ', g)
    g = re.sub(r'\s*/\s*', '/', g)
    return g


def extract_rock_grade(line):
    m = ROCK_GRADE_RE.search(line)
    if not m:
        return None
    grade = re.sub(r'\s+', '', m.group(0).strip()).lower()
    return grade, m.start(), m.end()


ICE_TOKEN = (
    r'(?:(?:P\d+\s*/\s*)?(?:WI\s*\d{1,2}[+-]?|W\d{1,2}[+-]?|AI\s*\d{1,2}[+-]?|M\d{1,2}[+-]?|A\d[+-]?|'
    r'I{1,3}|IV|V|VI|5\.\d{1,2}\s*[a-dA-D]?[+-]?(?:/[a-dA-D0-9]+[+-]?)?|'
    r'[2-6][+-]?(?:\s*(?:à|a|-)\s*[2-6][+-]?)?(?:/[2-6][+-]?)?))'
)
ICE_SEP = r'(?:\s*[,;/]\s*|\s+ou\s+)'
ICE_GRADE_END_RE = re.compile(rf'^\s*({ICE_TOKEN}(?:{ICE_SEP}{ICE_TOKEN})*\s*(?:R|X|mixte|dry)?)\s*$', re.I)
ICE_GRADE_ANY_END_RE = re.compile(rf'(?<![\w])((?:{ICE_TOKEN})(?:{ICE_SEP}(?:{ICE_TOKEN}))*\s*(?:R|X|mixte|dry)?)\s*$', re.I)


def parse_ice_heading(line, anchored=False):
    """Parse 'Name  length m  grade', 'Name grade length m', or 'Name grade'."""
    numbered = bool(re.match(r'^\s*(?:\(\d+\)|\d+\s*\)\.?|\d+\s*[\.\-)])\s*', line))
    s = re.sub(r'^\s*(?:\(\d+\)\s*|\d+\s*\)\.?\s*|\d+\s*[\.\-)]\s*)', '', line.strip())
    if not s or len(s) > 130:
        return None
    if re.search(r'\d{1,3}(?:[.,]\d+)?\s*m\b', s, re.I):
        s = re.sub(r'\s*\([^)]*\)\s*$', '', s).strip()
    lm = re.search(r'(\d{1,3}(?:[.,]\d+)?)\s*m(?:ètres?|etres?)?\b', s, re.I)
    if lm:
        before = s[:lm.start()].strip(' ,;:-–—')
        tail = s[lm.end():].strip().strip(',.;: ')
        tail = re.sub(r'\b(?:glace|mixte)\b\s*', '', tail, flags=re.I).strip(' ,;:')
        if tail:
            tail_clean = tail.replace('\n', ' ')
            gm = ICE_GRADE_END_RE.match(tail_clean)
            if gm and before:
                return normalize_grade(gm.group(1)), before, lm.group(1)
            # Grade at the end after a descriptive note: 'Name 700 m de dénivelé ... III, 3+ ou 4'
            gm_tail = ICE_GRADE_ANY_END_RE.search(tail_clean)
            if gm_tail and before and not ICE_GRADE_ANY_END_RE.search(before) and len(before.split()) <= 8:
                return normalize_grade(gm_tail.group(1)), before, lm.group(1)
            # Grade often appears before the length: 'Donnez-moi de l'Oxygène WI4+ 60m date'
            gm2 = ICE_GRADE_ANY_END_RE.search(before)
            if gm2 and gm2.start() >= 2:
                name_part = before[:gm2.start()].strip(' ,;:-–—')
                name_part = re.sub(r'^[^:]{1,12}\s*:\s*', lambda m: m.group(0) if False else '', name_part) if False else name_part
                name_part = re.sub(r'^[A-Za-zÀ-ÿ ]{2,12}\s*:\s*(?=\S)', '', name_part) if len(name_part.split(':', 1)[0]) <= 12 else name_part
                if name_part:
                    return normalize_grade(gm2.group(1)), name_part, lm.group(1)
        return None
    if anchored or numbered:
        gm = ICE_GRADE_ANY_END_RE.search(s)
        if gm and gm.start() >= 2:
            return normalize_grade(gm.group(1)), s[:gm.start()].strip(' ,;:-–—'), None
    return None


LATLONG_RE = re.compile(
    r'\blat(?:itude)?\s*[:=]?\s*(-?[4-6]\d[.,]\d+)\s*[,; ]*\s*(?:long|lon|longitude)\s*[:=]?\s*(-?\d{2,3}[.,]\d+)',
    re.I)
COORD_DEC_RE = re.compile(
    r'(?<!\d)([4-6]\d[.,]\d{3,})\s*(?:°\s*)?(?:N|Nord)?\s*[-–,; ]\s*(-?\d{2,3}[.,]\d{3,})(?!\d)', re.I)
COORD_DMS_RE = re.compile(
    r'(?:(?:N|Nord)\s*)?([4-6]\d)\s*[°\s]\s*(\d{1,2})\s*[\'’′]\s*(\d{1,2}(?:[.,]\d+)?)\s*[\"”″]?\s*'
    r'(?:(?:N|Nord|O|W|Ouest)\s*)?[,\-–; ]*\s*(-?\d{2,3})\s*[°\s]\s*(\d{1,2})\s*[\'’′]\s*'
    r'(\d{1,2}(?:[.,]\d+)?)\s*[\"”″]?\s*(?:O|W|Ouest)?', re.I)


def parse_coord_values(lat, lon):
    try:
        lat = float(str(lat).replace(',', '.'))
        lon = float(str(lon).replace(',', '.'))
    except Exception:
        return None
    if -80.5 <= lon <= -56.5 and 44 <= lat <= 63.5:
        return (lat, lon)
    if 56.5 <= lon <= 80.5 and 44 <= lat <= 63.5:
        return (lat, -lon)
    return None


def extract_coords(text):
    out = []
    for m in LATLONG_RE.finditer(text):
        c = parse_coord_values(m.group(1), m.group(2))
        if c:
            out.append((m.start(), c[0], c[1]))
    for m in COORD_DEC_RE.finditer(text):
        c = parse_coord_values(m.group(1), m.group(2))
        if c:
            out.append((m.start(), c[0], c[1]))
    for m in COORD_DMS_RE.finditer(text):
        try:
            lat = float(m.group(1)) + float(m.group(2)) / 60 + float(m.group(3).replace(',', '.')) / 3600
            lon_abs = abs(float(m.group(4))) + float(m.group(5)) / 60 + float(m.group(6).replace(',', '.')) / 3600
            c = parse_coord_values(lat, -lon_abs)
            if c:
                out.append((m.start(), c[0], c[1]))
        except Exception:
            pass
    seen = set()
    uniq = []
    for pos, lat, lon in sorted(out, key=lambda x: x[0]):
        k = (round(lat, 5), round(lon, 5))
        if k not in seen:
            seen.add(k)
            uniq.append((pos, lat, lon))
    return uniq


def haversine_km(lat1, lon1, lat2, lon2):
    R = 6371.0088
    p = math.radians
    p1, p2 = lat1 * p(1), lat2 * p(1)
    dp = (lat2 - lat1) * p(1)
    dl = (lon2 - lon1) * p(1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(min(1.0, math.sqrt(a)))


def load_docs():
    index = json.load(open(TOPO_INDEX))
    by_file = {item['url'].split('/')[-1]: item for item in index}
    by_file['GrosBonnet2016.pdf'] = by_file.get('topo_GrosBonnet_2016.zip', {
        'url': 'https://www.escaladequebec.com/topos/topo_GrosBonnet_2016.zip',
        'title': 'Gros Bonnet (FR)',
    })
    docs = []
    for fn in sorted(os.listdir(TEXT_DIR)):
        if not fn.endswith('.json'):
            continue
        name = fn[:-5]
        if name in SKIP_DOCS:
            continue
        d = json.load(open(os.path.join(TEXT_DIR, fn)))
        meta = by_file.get(name) or {
            'url': f'https://www.escaladequebec.com/topos/{name}',
            'title': name.replace('.pdf', ''),
        }
        docs.append({
            'file': name,
            'url': meta['url'],
            'title': meta['title'],
            'mode': 'ice' if name in ICE_DOCS else 'rock',
            'pages': d['pages'],
        })
    return docs


def extract_doc_routes(doc):
    mode = doc['mode']
    pages = doc['pages']
    page_coords = []
    for pi, text in enumerate(pages):
        for pos, lat, lon in extract_coords(text):
            page_coords.append({'page': pi, 'pos': pos, 'lat': lat, 'lon': lon})
    doc_routes = []
    section = ''
    for pi, text in enumerate(pages):
        text_clean = re.sub(r'[\ue000-\uf8ff\u200b-\u200f\u202a-\u202e\u2060-\u206f]', ' ', text)
        lines = [re.sub(r'[ \t\u00a0]+', ' ', x).strip() for x in text_clean.split('\n')]
        joined = []
        i = 0
        while i < len(lines):
            cur = lines[i]
            nxt = lines[i + 1] if i + 1 < len(lines) else ''
            if (mode == 'ice' and re.match(r'^\d+\s*\)\.', cur) and not ICE_GRADE_RE.search(cur)
                    and not re.search(r'\d+\s*m\b', cur)):
                parts = [cur]
                j = i + 1
                while j < len(lines) and j < i + 4 and lines[j] and len(lines[j]) < 70:
                    parts.append(lines[j])
                    j += 1
                    if ICE_GRADE_RE.search(parts[-1]):
                        break
                joined.append((' '.join(parts), i))
                i = j
                continue
            if cur and nxt and len(cur) < 70 and not ROCK_GRADE_RE.search(cur) and (
                ROCK_GRADE_RE.match(nxt) or (mode == 'ice' and (
                    ICE_GRADE_RE.match(nxt) or re.match(r'^\d+(?:[.,]\d+)?\s*m(?:ètres?|etres?)?\b', nxt)
                ))
            ):
                joined.append((cur + ' ' + nxt, i))
                i += 2
                continue
            joined.append((cur, i))
            i += 1
        prev_nonempty = ''
        for idx, (line, li) in enumerate(joined):
            if not line:
                continue
            if (mode == 'ice' and re.search(r'\(p\.\s*\d+\)', line) and len(line) < 90) or (
                re.match(r'^secteur\b', line, re.I) and len(line) < 80
            ):
                section = line.strip()
                prev_nonempty = line
                continue
            if line.startswith('Guide des cascades') or line == '**Photo ici-bas **':
                prev_nonempty = line
                continue
            nxt = joined[idx + 1][0] if idx + 1 < len(joined) else ''
            if mode == 'ice':
                anchored = bool(re.match(r'^(?:PA|PM|PH|FA|P\.A\.|P\.M\.|P\.H\.)\b', nxt, re.I))
                if not anchored:
                    anchored = bool(re.match(r'^\s*(?:\(\d+\)|\d+\s*[\.\-)])\s*', line))
                parsed = parse_ice_heading(line, anchored=anchored)
                if not parsed:
                    prev_nonempty = line
                    continue
                grade, name, len_str = parsed
                length_m = None
                if len_str:
                    try:
                        length_m = float(len_str.replace(',', '.'))
                    except Exception:
                        pass
            else:
                grade_info = extract_rock_grade(line)
                if not grade_info:
                    prev_nonempty = line
                    continue
                grade, gs, ge = grade_info
                before = line[:gs].strip()
                # Multi-pitch description: previous line names the route, this line begins with 'Moyenne 5.5...'.
                before_l = re.sub(r'^[-–•]\s*', '', before)
                if re.match(r'^(?:moyenne|longueur|approche|nombreuses?|premi[eè]re|deuxi[eè]me)\b', before_l, re.I) and prev_nonempty:
                    pm = re.search(r':\s*([^:]{2,60})$', prev_nonempty)
                    if pm:
                        before = pm.group(1).strip()
                    elif prev_nonempty.rstrip().endswith(':') and 2 <= len(prev_nonempty.rstrip()[:-1]) <= 45:
                        before = prev_nonempty.rstrip()[:-1].strip()
                    elif len(prev_nonempty) <= 45 and not ROCK_GRADE_RE.search(prev_nonempty):
                        before = prev_nonempty
                name = clean_name(before)
                length_m = None
                lm = re.search(r'(\d{1,3}(?:[.,]\d+)?)\s*m(?:ètres?|etres?)?\b', line, re.I)
                if lm:
                    try:
                        length_m = float(lm.group(1).replace(',', '.'))
                    except Exception:
                        pass
                if len(before) > 75:
                    prev_nonempty = line
                    continue
            name = clean_name(name)
            if not valid_name(name):
                prev_nonempty = line
                continue
            if re.search(r'https?://|www\.', name, re.I) or re.search(r'\b(?:page|guide des cascades)\b', normalize(name)):
                prev_nonempty = line
                continue
            coords = None
            if page_coords:
                same = [c for c in page_coords if c['page'] == pi]
                if same:
                    off = text.find(line[:40])
                    if off < 0:
                        off = 0
                    best = min(same, key=lambda c: abs(c['pos'] - off))
                    coords = (best['lat'], best['lon'])
                else:
                    best = min(page_coords, key=lambda c: (abs(c['page'] - pi), c['page']))
                    coords = (best['lat'], best['lon'])
            doc_routes.append({
                'doc': doc['file'], 'url': doc['url'], 'doc_title': doc['title'], 'mode': mode,
                'name': name, 'norm': normalize(name), 'grade': grade, 'length_m': length_m,
                'page': pi + 1, 'section': section,
                'lat': coords[0] if coords else None,
                'lon': coords[1] if coords else None,
                'coord_source': 'pdf' if coords else None,
            })
            prev_nonempty = line
    doc['pdf_coords'] = sorted({(round(lat, 6), round(lon, 6)) for c in page_coords for lat, lon in [(c['lat'], c['lon'])]})
    return doc_routes


def load_existing():
    routes = json.load(open(ROUTES_FILE))['routes']
    by_name = defaultdict(list)
    climb_acts = {'rock', 'ice', 'mixed'}
    for r in routes:
        if r.get('activity') not in climb_acts:
            continue
        if not isinstance(r.get('lat'), (int, float)) or not isinstance(r.get('lon'), (int, float)):
            continue
        entry = {
            'name': r.get('name'), 'lat': r['lat'], 'lon': r['lon'],
            'activity': r.get('activity'), 'eq': r.get('escaladeQuebecUrl'),
        }
        for k in name_keys(normalize(r.get('name'))):
            by_name[k].append(entry)
    return routes, by_name


def load_fqme_sites():
    fq = json.load(open(FQME_SYNC))
    sites = []
    for key in ('escalades', 'glaces'):
        for s in fq.get(key, []):
            name = s.get('name') or ''
            for suffix in (' (rock)', ' (ice)'):
                if name.endswith(suffix):
                    name = name[:-len(suffix)]
            try:
                sites.append({'name': name, 'lat': float(s['latitude']), 'lon': float(s['longitude'])})
            except Exception:
                pass
    return sites


def doc_sig_tokens(text):
    toks = set(normalize(text).split())
    return {t for t in toks if len(t) >= 3 and not t.isdigit() and t not in STOP_WORDS}


def fqme_anchor_for_doc(doc, sites):
    doc_sig = doc_sig_tokens(doc['title'] + ' ' + doc['file'][:-4])
    if not doc_sig:
        return None
    best = None
    for s in sites:
        st = set(normalize(s['name']).split())
        site_sig = {t for t in st if len(t) >= 3 and not t.isdigit() and t not in STOP_WORDS}
        if not site_sig:
            continue
        if doc_sig <= site_sig or site_sig <= doc_sig:
            score = len(doc_sig & site_sig) + 0.01 * len(site_sig)
            if best is None or score > best[0]:
                best = (score, s)
    if best:
        return (best[1]['lat'], best[1]['lon'])
    return None


def cluster_anchor(routes, existing_by_name):
    """Find a strong existing-route coordinate cluster near which this doc sits."""
    hits = []
    for r in routes:
        n = r['norm']
        if len(n) < 4:
            continue
        for e in existing_by_name.get(n, []):
            if not same_climb(r['mode'], e['activity']):
                continue
            hits.append((e['lat'], e['lon']))
    if len(hits) < 3:
        return None
    clusters = defaultdict(list)
    for lat, lon in hits:
        clusters[(round(lat, 2), round(lon, 2))].append((lat, lon))
    best = max(clusters.values(), key=len)
    if len(best) < 3 or len(best) < 0.15 * len(routes):
        return None
    if len(best) < 0.5 * len(hits):
        return None
    return (sum(x[0] for x in best) / len(best), sum(x[1] for x in best) / len(best))


def same_climb(mode, activity):
    if mode == 'rock':
        return activity in ('rock', 'mixed')
    return activity in ('ice', 'mixed')


def existing_coord_for_route(mode, norm_name, existing_by_name, anchor, coarse):
    hits = [e for e in existing_by_name.get(norm_name, []) if same_climb(mode, e['activity'])]
    if not hits:
        return None
    # Deduplicate coordinates into loose clusters.
    clusters = []
    for e in hits:
        placed = False
        for c in clusters:
            if haversine_km(c[0]['lat'], c[0]['lon'], e['lat'], e['lon']) <= 2.0:
                c.append(e)
                placed = True
                break
        if not placed:
            clusters.append([e])
    if len(clusters) != 1:
        return None
    c = clusters[0]
    lat = sum(x['lat'] for x in c) / len(c)
    lon = sum(x['lon'] for x in c) / len(c)
    if anchor and not coarse:
        if haversine_km(lat, lon, anchor[0], anchor[1]) > 5.0:
            return None
    return (lat, lon)


def assign_coords_and_dedupe(docs, extracted_by_doc, existing_routes, existing_by_name, sites):
    new_routes = []
    stats = []
    seen = defaultdict(list)  # norm -> [(lat, lon, mode, doc)]
    for doc in docs:
        fn = doc['file']
        routes = extracted_by_doc.get(fn, [])
        if not routes:
            stats.append((fn, doc['mode'], 0, 0, 0, 0, 'no-routes'))
            continue
        anchor = None
        anchor_label = 'none'
        if fn in MANUAL_ANCHORS:
            lat, lon, coarse = MANUAL_ANCHORS[fn]
            anchor = (lat, lon)
            anchor_label = 'manual-coarse' if coarse else 'manual'
        if anchor is None:
            fq = fqme_anchor_for_doc(doc, sites)
            if fq:
                anchor = fq
                anchor_label = 'fqme'
                coarse = False
        if anchor is None:
            ca = cluster_anchor(routes, existing_by_name)
            if ca:
                anchor = ca
                anchor_label = 'cluster'
                coarse = False
        if anchor is None:
            anchor = (47.0, -71.5)
            anchor_label = 'default'
            coarse = True

        # If a topo has several reference points and every extracted route got the
        # same one (usually the parking), use the median point (usually the cliff).
        pdfs = doc.get('pdf_coords') or []
        used_coords = {(r['lat'], r['lon']) for r in routes if r['lat'] is not None}
        if len(pdfs) >= 2 and len(used_coords) == 1 and len(routes) >= 4:
            mlat = sorted(c[0] for c in pdfs)[len(pdfs) // 2]
            mlon = sorted(c[1] for c in pdfs)[len(pdfs) // 2]
            for r in routes:
                if r['lat'] is not None:
                    r['lat'], r['lon'] = mlat, mlon

        before = len(routes)
        # Deduplicate repeated names inside one document first.
        deduped = []
        doc_seen = set()
        for r in routes:
            key = (route_key(r['norm']), r['mode'])
            if key in doc_seen:
                continue
            doc_seen.add(key)
            deduped.append(r)
        after_doc_dedupe = len(deduped)

        added = 0
        dup_existing = 0
        dup_new = 0
        coords_filled = 0
        for r in deduped:
            lat, lon = r['lat'], r['lon']
            if lat is None or lon is None:
                ex = existing_coord_for_route(r['mode'], r['norm'], existing_by_name, anchor, coarse)
                if ex:
                    lat, lon = ex
                    r['coord_source'] = 'existing'
                else:
                    lat, lon = anchor
                    r['coord_source'] = anchor_label
                coords_filled += 1
            # Keep coordinates away from obviously out-of-province results.
            if not (44.0 <= lat <= 63.5 and -80.5 <= lon <= -56.5):
                lat, lon = anchor
                r['coord_source'] = anchor_label
            # Existing route check (exact name or aka alias).
            is_dup = False
            candidate_existing = []
            for k in name_keys(r['norm']):
                if k in existing_by_name:
                    candidate_existing.extend(existing_by_name[k])
                rk = route_key(k)
                if rk in existing_by_name:
                    candidate_existing.extend(existing_by_name[rk])
            for e in candidate_existing:
                if not same_climb(r['mode'], e['activity']):
                    continue
                d = haversine_km(lat, lon, e['lat'], e['lon'])
                if e['eq'] == r['url']:
                    en = normalize(e['name'])
                    if strip_article(r['norm']) == strip_article(en) and d <= 2.0:
                        is_dup = True
                        break
                    r_words = {w for w in r['norm'].split() if w != 'aka'}
                    e_words = {w for w in en.split() if w != 'aka'}
                    if r_words == e_words and d <= 2.0:
                        is_dup = True
                        break
                    if r['norm'] == en:
                        is_dup = True
                        break
                if d <= 2.0:
                    is_dup = True
                    break
            if is_dup:
                dup_existing += 1
                continue
            # New route duplicates (same doc repeated or close crags).
            for (nlat, nlon, nmode, ndoc) in seen.get(route_key(r['norm']), []):
                if nmode != r['mode']:
                    continue
                if ndoc == r['doc'] or haversine_km(lat, lon, nlat, nlon) <= 1.0:
                    is_dup = True
                    break
            if is_dup:
                dup_new += 1
                continue
            seen[route_key(r['norm'])].append((lat, lon, r['mode'], r['doc']))
            r['lat'] = round(lat, 6)
            r['lon'] = round(lon, 6)
            r['doc_anchor'] = anchor_label
            new_routes.append(r)
            added += 1
        stats.append((fn, doc['mode'], before, after_doc_dedupe, added, dup_existing, f'{anchor_label} dup={dup_new} filled={coords_filled}'))

    # Attach nearest peaks within 2 km, following src/lib route_peak_link policy.
    peaks = json.load(open(PEAKS_FILE))
    cols = peaks['cols']
    regions = peaks.get('regions', [])
    grid = defaultdict(list)
    cell = 0.02
    unnamed_re = re.compile(r'^unnamed(?:\s+peak)?(?:\s+\d+)?$', re.I)
    generic_re = re.compile(r'^(?:sommet|summit|peak|hill)$', re.I)
    numbered_re = re.compile(r'^(?:peak|sommet|summit|alt\.?|altitude|hill|mont)\s+\d+(?:\.\d+)?$', re.I)
    for i in range(len(cols['id'])):
        name = str(cols['name'][i] or '').strip()
        lat, lon = cols['lat'][i], cols['lon'][i]
        if not name or unnamed_re.match(name) or generic_re.match(name) or numbered_re.match(name):
            continue
        if not (isinstance(lat, (int, float)) and isinstance(lon, (int, float))):
            continue
        if not (44.0 <= lat <= 63.5 and -80.5 <= lon <= -56.5):
            continue
        grid[(int(math.floor(lat / cell)), int(math.floor(lon / cell)))].append((lat, lon, name, i))
    linked = 0
    for r in new_routes:
        lat, lon = r['lat'], r['lon']
        best = None
        best_d = 2.0
        for dy in range(-1, 2):
            for dx in range(-1, 2):
                for plat, plon, pname, pi in grid.get((int(math.floor(lat / cell)) + dy, int(math.floor(lon / cell)) + dx), []):
                    d = haversine_km(lat, lon, plat, plon)
                    if d < best_d:
                        best_d = d
                        best = (pname, pi)
        if best:
            pname, pi = best
            reg = regions[cols['region'][pi]] if 'region' in cols and cols['region'][pi] is not None and cols['region'][pi] < len(regions) else 'Quebec'
            r['peakId'] = cols['id'][pi]
            r['peakName'] = pname
            r['region'] = reg or 'Quebec'
            r['distanceKm'] = round(best_d, 3)
            linked += 1
        else:
            r['peakId'] = None
            r['peakName'] = None
            r['region'] = 'Quebec'
            r['distanceKm'] = None
    return new_routes, stats, linked


def image_slug(filename):
    base = filename[:-4].lower()
    base = unicodedata.normalize('NFD', base)
    base = ''.join(c for c in base if unicodedata.category(c) != 'Mn')
    base = re.sub(r'[^a-z0-9]+', '-', base).strip('-')
    return base


def pdf_path_for(doc_file):
    if doc_file == 'GrosBonnet2016.pdf':
        p = os.path.join(PDF_DIR, 'grosbonnet', 'topo_escalade_Gros Bonnet_2016.pdf')
        if os.path.exists(p):
            return p
    p = os.path.join(PDF_DIR, doc_file)
    if os.path.exists(p):
        return p
    if p.endswith('.zip'):
        import zipfile
        try:
            with zipfile.ZipFile(p) as z:
                for n in z.namelist():
                    if n.lower().endswith('.pdf'):
                        out = os.path.join(PDF_DIR, os.path.basename(n))
                        with open(out, 'wb') as f:
                            f.write(z.read(n))
                        return out
        except Exception:
            pass
    return None


def render_thumbnail(doc_file, slug):
    if pdfium is None:
        return False
    os.makedirs(IMAGE_DIR, exist_ok=True)
    out = os.path.join(IMAGE_DIR, f'{slug}.jpg')
    if os.path.exists(out) and os.path.getsize(out) > 1000:
        return True
    path = pdf_path_for(doc_file)
    if not path:
        return False
    try:
        pdf = pdfium.PdfDocument(path)
        page = pdf[0]
        bitmap = page.render(scale=0.85)
        img = bitmap.to_pil()
        img.thumbnail((640, 900))
        img = img.convert('RGB')
        img.save(out, 'JPEG', quality=74, optimize=True)
        return True
    except Exception as e:
        print('thumb fail', doc_file, e)
        return False


def build_route_record(r, slug, image_ok):
    h = hashlib.sha1(f"{r['doc']}|{r['page']}|{r['mode']}|{r['norm']}".encode()).hexdigest()[:10]
    activity, grade, grade_details = normalize_climbing_grade(r['mode'], r.get('grade'))
    kind = {'ice': 'Ice route', 'mixed': 'Mixed route', 'rock': 'Rock route'}[activity]
    title = r.get('doc_title') or r['doc'].replace('.pdf', '')
    section = re.sub(r'\s+', ' ', str(r.get('section') or '')).strip()
    desc = f'Escalade Québec — {title}'
    if section:
        desc += f' ({section})'
    desc += '.'
    rec = {
        'id': f'eq-{slug}-{h}',
        'source': 'escaladequebec',
        'name': r['name'],
        'activity': activity,
        'kind': kind,
        'grade': grade,
        'lat': r['lat'],
        'lon': r['lon'],
        'peakId': r.get('peakId'),
        'peakName': r.get('peakName'),
        'region': r.get('region') or 'Quebec',
        'distanceKm': r.get('distanceKm'),
        'style': None,
        'description': desc,
        'escaladeQuebecUrl': r['url'],
        'imageUrl': f'{IMAGE_URL_PREFIX}/{slug}.jpg' if image_ok else None,
        'imageCredit': 'Escalade Québec',
        'imageSourceUrl': r['url'],
        'gradeSource': 'Escalade Québec' if grade else None,
        'gradeSourceUrl': r['url'] if grade else None,
    }
    if grade_details:
        rec['gradeDetails'] = grade_details
    if r.get('length_m'):
        rec['lengthKm'] = round(float(r['length_m']) / 1000.0, 3)
    if not rec['imageUrl']:
        rec.pop('imageUrl', None)
        rec.pop('imageCredit', None)
        rec.pop('imageSourceUrl', None)
    if not rec['gradeSource']:
        rec.pop('gradeSource', None)
        rec.pop('gradeSourceUrl', None)
    return rec


def main():
    write = '--write' in sys.argv
    docs = load_docs()
    extracted_by_doc = {}
    all_extracted = []
    print('Extracting', len(docs), 'documents...')
    for doc in docs:
        routes = extract_doc_routes(doc)
        extracted_by_doc[doc['file']] = routes
        all_extracted.extend(routes)
        print(f"  {doc['file']:44} {doc['mode']:4} {len(routes):4} pdfcoords={sum(1 for r in routes if r['lat'] is not None):4}")
    json.dump(all_extracted, open('/tmp/eq-extracted.json', 'w'), ensure_ascii=False, indent=1)
    print('Extracted total', len(all_extracted), Counter(r['mode'] for r in all_extracted))

    existing_routes, existing_by_name = load_existing()
    sites = load_fqme_sites()
    new_routes, stats, linked = assign_coords_and_dedupe(docs, extracted_by_doc, existing_routes, existing_by_name, sites)
    print('\nDoc summary (before, uniqueInDoc, added, dupExisting, note):')
    for s in stats:
        print(f'{s[0]:44} {s[1]:4} before={s[2]:4} uniq={s[3]:4} added={s[4]:4} dupEx={s[5]:4} {s[6]}')
    print('\nNEW ROUTES', len(new_routes), Counter(r['mode'] for r in new_routes), 'peakLinked', linked)
    print('coord sources (new):', Counter(r.get('coord_source') for r in new_routes))
    print('images ready test: pdfium=', pdfium is not None)

    docs_used = sorted({r['doc'] for r in new_routes})
    if write:
        os.makedirs(IMAGE_DIR, exist_ok=True)
        for fn in sorted({r['doc'] for r in all_extracted}):
            if fn in docs_used:
                slug = image_slug(fn)
                render_thumbnail(fn, slug)
        records = []
        for r in new_routes:
            slug = image_slug(r['doc'])
            image_ok = os.path.exists(os.path.join(IMAGE_DIR, f'{slug}.jpg'))
            records.append(build_route_record(r, slug, image_ok))
        out_routes = existing_routes + records
        json.dump({'v': 2, 'routes': out_routes}, open(ROUTES_FILE, 'w'), ensure_ascii=False, separators=(',', ':'))
        print('WROTE', len(out_routes), 'routes (+', len(records), ')')
        # Keep a compact import report for debugging.
        json.dump({'added': len(records), 'by_mode': Counter(r['activity'] for r in records), 'docs': len(docs_used)},
                  open('/tmp/eq-import-report.json', 'w'), default=dict)
    else:
        preview = []
        for d in docs_used:
            rs = [r for r in new_routes if r['doc'] == d]
            preview.append({'doc': d, 'title': rs[0]['doc_title'], 'mode': rs[0]['mode'], 'count': len(rs),
                            'samples': [(r['name'], r['grade'], r['lat'], r['lon'], r['coord_source']) for r in rs[:5]]})
        json.dump(preview, open('/tmp/eq-import-preview.json', 'w'), ensure_ascii=False, indent=1)
        json.dump(new_routes, open('/tmp/eq-new-preview.json', 'w'), ensure_ascii=False, indent=1)
        print('\nPreview by doc:')
        for p in sorted(preview, key=lambda x: -x['count']):
            print(f"  {p['count']:4} {p['mode']:4} {p['doc']:40} {p['title'][:30]}")
        print('\nSamples:')
        for p in sorted(preview, key=lambda x: -x['count'])[:12]:
            print(' ', p['doc'], '::')
            for s in p['samples']:
                print('    ', s)


if __name__ == '__main__':
    main()
