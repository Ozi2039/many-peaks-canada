import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { setNumberLocale } from './format';

export type Language = 'en' | 'fr';

const STORAGE_KEY = 'manypeaks-canada.language';

const EN: Record<string, string> = {
  'lang.switch': 'Français',
  'lang.switchTitle': 'Switch to French',
  'theme.toLight': 'Switch to light theme',
  'theme.toDark': 'Switch to dark theme',
  'boot.loading': 'Loading Canadian summits',
  'boot.error': 'The summit data could not load.',
  'boot.reload': 'Check your connection and reload the page.',
  'common.away': 'away',
  'common.yes': 'Yes',
  'common.no': 'No',
  'common.way': 'way',
  'common.ways': 'ways',
  'common.summit': 'summit',
  'common.summits': 'summits',
  'common.route': 'route',
  'common.routes': 'routes',
  'common.peak': 'peak',
  'common.peaks': 'peaks',
  'common.namedPeaks': 'named peaks',
  'common.savedPeak': 'saved peak',
  'common.savedPeaks': 'saved peaks',
  'common.found': 'found',
  'sidebar.aria': 'Summit browser',
  'sidebar.close': 'Close summit browser',
  'tab.summits': 'Summits',
  'tab.routes': 'Routes',
  'coverage.summits': 'Canada · All mapped summits',
  'coverage.routes': 'Canada · Trails, climbing, ski & mountain routes',
  'stats.aria': 'Canada summits at a glance',
  'stats.summits': 'Summits',
  'stats.named': 'Named',
  'stats.highest': 'Highest · {name}',
  'search.summits.placeholder': 'Search summits, ranges, regions…',
  'search.summits.aria': 'Search summits',
  'search.routes.placeholder': 'Search routes, grades, peaks…',
  'search.routes.aria': 'Search routes',
  'search.clear': 'Clear search',
  'search.clearRoutes': 'Clear route search',
  'search.kbd': 'Press / to search',
  'filter.region.title': 'Filter by province or territory',
  'filter.allRegions': 'All provinces & territories',
  'filter.band.title': 'Filter by elevation band',
  'filter.allHeights': 'All heights',
  'band.under1000': 'Under 1,000 m',
  'band.1000': '1,000–1,999 m',
  'band.2000': '2,000–2,999 m',
  'band.3000': '3,000–3,999 m',
  'band.4000': '4,000–4,999 m',
  'band.5000': '5,000 m +',
  'sort.title': 'Sort summits',
  'sort.nearest': 'Nearest',
  'sort.high': 'Highest',
  'sort.low': 'Lowest',
  'sort.az': 'A–Z',
  'near.title.on': 'Stop sorting by distance',
  'near.title.off': 'Sort summits by distance from your location',
  'near.loading': 'Locating…',
  'near.active': 'Nearest to you',
  'near.idle': 'Near me',
  'saved.title.on': 'Show all summits',
  'saved.title.off': 'Show only saved summits',
  'saved.label': 'Saved',
  'unnamed.title': 'Show unnamed summits in the list. They always appear on the map.',
  'unnamed.label': 'Unnamed',
  'fit.title': 'Fit the map to these results',
  'fit.label': 'Fit results',
  'list.summits.aria': 'Summits',
  'list.routes.aria': 'Routes',
  'empty.noSaved': 'No saved summits yet',
  'empty.noSavedMatch': 'No saved summits match',
  'empty.noNamed': 'No named summits here',
  'empty.noSummits': 'No summits match',
  'empty.noSavedBody': 'Open a summit and press the bookmark button to save it here.',
  'empty.tryDifferent': 'Try a different name, region, or elevation band.',
  'empty.unnamedBody': '{count} unnamed summits match these filters. They are on the map, or you can add them to the list.',
  'empty.showAll': 'Show all summits',
  'empty.showUnnamed': 'Show unnamed summits',
  'empty.reset': 'Reset filters',
  'peak.volcano': 'Volcano',
  'list.showMore': 'Show more',
  'list.remaining': '{count} remaining',
  'list.end': 'End of results · {count} {noun}',
  'routes.activity.aria': 'Filter routes by activity',
  'routes.option.all': 'All routes',
  'routes.option.rock': 'Rock',
  'routes.option.ice': 'Ice',
  'routes.option.mixed': 'Mixed',
  'routes.option.ski': 'Ski',
  'routes.option.mountaineering': 'Mountaineering',
  'routes.option.title.all': 'Show all route types',
  'routes.option.title.rock': 'Rock climbing',
  'routes.option.title.ice': 'Ice climbing',
  'routes.option.title.mixed': 'Mixed climbing',
  'routes.option.title.ski': 'Backcountry skiing',
  'routes.option.title.mountaineering': 'Mountaineering',
  'routes.region.title': 'Filter routes by province or territory',
  'routes.grade.title': 'Filter routes by grade',
  'routes.grade.all': 'All grades',
  'routes.road.title.on': 'Show all trails and routes',
  'routes.road.title.off': 'Show only trails and routes within 1 km of a road',
  'routes.road.label': 'Road access',
  'routes.nearMe.title.on': 'Stop sorting routes by distance',
  'routes.nearMe.title.off': 'Sort routes by distance from your location',
  'routes.loading': 'Loading routes…',
  'routes.loadingBody': 'Reading climbing, ski, and mountain routes from OpenStreetMap.',
  'routes.error': 'Routes could not load',
  'routes.errorBody': 'Check your connection and reload the page.',
  'routes.empty': 'No routes match',
  'routes.emptyBody': 'Try a different name, activity, grade, or region.',
  'routes.reset': 'Reset route filters',
  'routes.near': 'Near {name}',
  'footer.data': 'Data',
  'grade.noGrade': 'No grade listed',
  'grade.group.rock': 'Rock',
  'grade.group.ice': 'Ice',
  'grade.group.mixed': 'Mixed',
  'grade.group.ski': 'Ski',
  'grade.group.mountaineering': 'Alpine',
  'detail.summitProfile': 'Summit profile',
  'detail.routeProfile': 'Route profile',
  'detail.trailProfile': 'Trail profile',
  'detail.saveSummit': 'Save summit',
  'detail.saveTrail': 'Save trail',
  'detail.removeSaved': 'Remove from saved',
  'detail.saveAria': 'Save {name}',
  'detail.removeSavedAria': 'Remove {name} from saved summits',
  'detail.removeSavedTrailAria': 'Remove {name} from saved trails',
  'detail.copy': 'Copy link to this summit',
  'detail.copyAria': 'Copy link to {name}',
  'detail.copied': 'Link copied',
  'detail.closeSummit': 'Close summit profile',
  'detail.closeRoute': 'Close route profile',
  'detail.photoSource': 'View the photo source for {name}',
  'detail.photoSourcePeak': 'View the {name} photo source',
  'detail.altAria': 'Elevation {m} metres, {ft} feet',
  'detail.sunAria': 'Sunrise and sunset today in your local time',
  'detail.sunrise': 'Sunrise',
  'detail.sunset': 'Sunset',
  'detail.daylight': 'Daylight',
  'detail.polarDay': 'Polar day',
  'detail.polarNight': 'Polar night',
  'detail.prominence': 'Prominence',
  'detail.range': 'Range',
  'detail.region': 'Region',
  'detail.type': 'Type',
  'detail.coordinates': 'Coordinates',
  'detail.summit': 'Summit',
  'detail.volcano': 'Volcano',
  'detail.about': 'About {name}',
  'detail.readWiki': 'Read on Wikipedia',
  'detail.orbit': 'Orbit summit',
  'detail.stopOrbit': 'Stop orbit',
  'detail.zoomCloser': 'Zoom closer',
  'detail.routesNearby': 'Routes nearby',
  'detail.finding': 'Finding trails and routes near this summit…',
  'detail.trailsError': 'Trails and routes could not load. Try again.',
  'detail.noTrails': 'No mapped trails or routes within 15 km.',
  'detail.activity.all': 'All',
  'detail.activity.hike': 'Hike',
  'detail.activity.rock': 'Rock',
  'detail.activity.ice': 'Ice',
  'detail.activity.mixed': 'Mixed',
  'detail.activity.ski': 'Ski',
  'detail.activity.mountaineering': 'Mountaineering',
  'detail.showAllRoutes': 'Show all routes',
  'detail.showActivity': 'Show {activity} routes',
  'detail.grade': 'Grade',
  'detail.allGrades': 'All grades',
  'detail.noGrade': 'No grade listed',
  'detail.summitOnly': 'Summit only',
  'detail.saved': 'Saved',
  'detail.onMap': 'On map',
  'detail.showMap': 'Show map',
  'detail.summitOnlyTitleOn': 'Show all nearby trails',
  'detail.summitOnlyTitleOff': 'Show only trails that reach the summit',
  'detail.savedTitleOn': 'Show all nearby routes',
  'detail.savedTitleOff': 'Show only saved routes',
  'detail.trailsOnTitleOn': 'Hide trails on the map',
  'detail.trailsOnTitleOff': 'Show trails on the map',
  'detail.noSavedNearby': 'No saved routes within 15 km. Tap the bookmark on a route to save it.',
  'detail.noActivity': 'No {saved}routes of this type within 15 km.',
  'detail.noGradeMatch': 'No {saved}routes match this grade near this summit.',
  'detail.noReach': 'No mapped trail or route reaches this summit. Turn off Summit only to see nearby routes.',
  'detail.showingReach': 'Showing trails and routes that reach the summit (within 250 m).',
  'detail.more': '+{count} more on the map. Select a trail line or route point to open it.',
  'detail.source': 'Trails & routes from OpenStreetMap and OpenBeta · routes within 15 km',
  'detail.nearbySummits': 'Nearby summits',
  'detail.summitTag': 'Summit',
  'detail.savedRouteAria': 'Saved route',
  'detail.nearest': 'nearest',
  'detail.away': 'away',
  'trail.place': 'Near {peak}, {region}',
  'trail.reachesSummit': 'Reaches summit',
  'trail.ways': '{count} mapped {noun}',
  'trail.waysOne': '1 mapped way',
  'trail.waysMany': '{count} mapped ways',
  'trail.fromSummit': 'From summit',
  'trail.nearestPoint': 'Nearest point',
  'trail.totalLength': 'Total length',
  'trail.trailLength': 'Trail length',
  'trail.routeLength': 'Route length',
  'trail.estTime': 'Est. time · one way',
  'trail.grade': 'Grade',
  'trail.type': 'Type',
  'trail.activity': 'Activity',
  'trail.nearestSummit': 'Nearest summit',
  'trail.range': 'Range',
  'trail.region': 'Region',
  'trail.surface': 'Surface',
  'trail.official': 'Official route',
  'trail.difficulty': 'Difficulty',
  'trail.trailGrade': 'Trail grade',
  'trail.style': 'Style',
  'trail.pitches': 'Pitches',
  'trail.direction': 'Direction',
  'trail.oneWay': 'One-way',
  'trail.length': 'Length',
  'trail.elevationGain': 'Elevation gain',
  'trail.routeRef': 'Route ref',
  'trail.routeNetwork': 'Route network',
  'trail.roadAccess': 'Road access',
  'trail.access': 'Access',
  'trail.closestPoint': 'Closest point',
  'trail.about': 'About this route',
  'trail.gradeSource': 'Grade source:',
  'trail.skiTerrain': 'Ski terrain',
  'trail.skiArea': 'Ski area highlighted',
  'trail.bowl': 'Bowl highlighted',
  'trail.bowlFallback': 'A broad bowl area around the route is highlighted on the map.',
  'trail.oneWayDescent': 'This route is marked as a one-way descent.',
  'trail.descentSections': 'Descent sections',
  'trail.mapped': '{count} mapped',
  'trail.noneMapped': 'None mapped',
  'trail.descentRun': 'Descent run',
  'trail.noDescents': 'No separate downhill runs are mapped near this route. The highlighted bowl shows its terrain.',
  'trail.walk': 'Walk in satellite',
  'trail.stopWalk': 'Stop walk',
  'trail.walkTitleOn': 'Stop walking this trail',
  'trail.walkTitleOff': 'Walk along this trail from start to end in satellite view',
  'trail.back': 'Back to summit',
  'trail.mountainProject': 'View on Mountain Project',
  'trail.photoAlt': '{name} near {peak}',
  'trail.noRoad': 'No road within 1 km',
  'trail.atRoad': 'Yes · at a road',
  'trail.withinRoad': 'Yes · within 1 km of a road',
  'trail.fromRoad': 'Yes · {metres} m from a road',
  'trail.foot': 'Foot',
  'trail.bicycle': 'Bicycle',
  'trail.horse': 'Horse',
  'trail.network.iwn': 'International route',
  'trail.network.nwn': 'National route',
  'trail.network.rwn': 'Regional route',
  'trail.network.lwn': 'Local route',
  'trail.noLength': 'length not listed',
  'trail.statsHike': '{distance} from summit, {length} long, about {time} one way, {level} difficulty',
  'trail.statsHikeNoLength': '{distance} from summit, length not listed, {level} difficulty',
  'trail.statsRoute': '{distance} from summit, grade {grade}, {length}',
  'map.aria': '3D summit map',
  'map.loading': 'Loading the map',
  'map.error': 'The 3D map could not start. WebGL may be turned off in this browser.',
  'map.noMatch': 'No summits match',
  'map.noMatchBody': 'Change your search or filters to see summits again.',
  'map.reset': 'Reset filters',
  'map.explore': 'Explore summits',
  'map.satellite': 'Satellite',
  'map.toMap': 'Switch to map view',
  'map.toSatellite': 'Switch to satellite view',
  'map.random': 'Random summit',
  'map.randomTitle': 'Fly to a random summit in the current results',
  'map.hint': 'Drag to orbit · Scroll to zoom · Click a summit',
  'map.legend': 'Elevation',
  'map.legendAria': 'Elevation colour legend',
  'map.imagery': 'Imagery:',
  'map.relief': 'Relief:',
  'map.controls': 'Map controls',
  'map.overview': 'Show all of Canada',
  'map.overviewAria': 'Overview',
  'map.3dOff': '3D is off in Lite render quality',
  'map.flat': 'Switch to flat map',
  'map.3d': 'Switch to 3D terrain',
  'map.resetNorth': 'Reset north',
  'map.quality': 'Render quality',
  'map.qualityTitle': 'Render quality: {title}',
  'map.auto': 'Auto',
  'map.autoOn': 'Auto ({label} on this device)',
  'map.autoOption': 'Auto · {label}',
  'map.forDevice': 'For this device: {hint}',
  'map.zoomIn': 'Zoom in',
  'map.zoomOut': 'Zoom out',
  'quality.high': 'High',
  'quality.balanced': 'Balanced',
  'quality.lite': 'Lite',
  'quality.high.hint': 'Full 3D, relief shading, every label',
  'quality.balanced.hint': '3D terrain, fewer labels, less detail',
  'quality.lite.hint': 'Flat map, no relief shading, fastest',
  'near.error.unavailable': 'Location is not available in this browser.',
  'near.error.denied': 'Location permission was denied.',
  'near.error.failed': 'Could not find your location.',
};

const FR: Record<string, string> = {
  'lang.switch': 'English',
  'lang.switchTitle': 'Passer à l’anglais',
  'theme.toLight': 'Passer au thème clair',
  'theme.toDark': 'Passer au thème sombre',
  'boot.loading': 'Chargement des sommets canadiens',
  'boot.error': 'Les données des sommets n’ont pas pu être chargées.',
  'boot.reload': 'Vérifiez votre connexion et rechargez la page.',
  'common.away': 'd’ici',
  'common.yes': 'Oui',
  'common.no': 'Non',
  'common.way': 'tronçon',
  'common.ways': 'tronçons',
  'common.summit': 'sommet',
  'common.summits': 'sommets',
  'common.route': 'itinéraire',
  'common.routes': 'itinéraires',
  'common.peak': 'sommet',
  'common.peaks': 'sommets',
  'common.namedPeaks': 'sommets nommés',
  'common.savedPeak': 'sommet enregistré',
  'common.savedPeaks': 'sommets enregistrés',
  'common.found': 'trouvés',
  'sidebar.aria': 'Navigateur de sommets',
  'sidebar.close': 'Fermer le navigateur de sommets',
  'tab.summits': 'Sommets',
  'tab.routes': 'Itinéraires',
  'coverage.summits': 'Canada · Tous les sommets cartographiés',
  'coverage.routes': 'Canada · Sentiers, escalade, ski et itinéraires de montagne',
  'stats.aria': 'Les sommets du Canada en bref',
  'stats.summits': 'Sommets',
  'stats.named': 'Nommés',
  'stats.highest': 'Plus haut · {name}',
  'search.summits.placeholder': 'Rechercher sommets, chaînes, régions…',
  'search.summits.aria': 'Rechercher des sommets',
  'search.routes.placeholder': 'Rechercher itinéraires, cotations, sommets…',
  'search.routes.aria': 'Rechercher des itinéraires',
  'search.clear': 'Effacer la recherche',
  'search.clearRoutes': 'Effacer la recherche d’itinéraires',
  'search.kbd': 'Appuyez sur / pour rechercher',
  'filter.region.title': 'Filtrer par province ou territoire',
  'filter.allRegions': 'Toutes les provinces et territoires',
  'filter.band.title': 'Filtrer par tranche d’altitude',
  'filter.allHeights': 'Toutes les altitudes',
  'band.under1000': 'Moins de 1 000 m',
  'band.1000': '1 000–1 999 m',
  'band.2000': '2 000–2 999 m',
  'band.3000': '3 000–3 999 m',
  'band.4000': '4 000–4 999 m',
  'band.5000': '5 000 m +',
  'sort.title': 'Trier les sommets',
  'sort.nearest': 'Plus proches',
  'sort.high': 'Plus hauts',
  'sort.low': 'Plus bas',
  'sort.az': 'A–Z',
  'near.title.on': 'Arrêter le tri par distance',
  'near.title.off': 'Trier les sommets par distance depuis votre position',
  'near.loading': 'Localisation…',
  'near.active': 'Plus proches de vous',
  'near.idle': 'Près de moi',
  'saved.title.on': 'Afficher tous les sommets',
  'saved.title.off': 'Afficher seulement les sommets enregistrés',
  'saved.label': 'Enregistrés',
  'unnamed.title': 'Afficher les sommets sans nom dans la liste. Ils apparaissent toujours sur la carte.',
  'unnamed.label': 'Sans nom',
  'fit.title': 'Ajuster la carte à ces résultats',
  'fit.label': 'Ajuster',
  'list.summits.aria': 'Sommets',
  'list.routes.aria': 'Itinéraires',
  'empty.noSaved': 'Aucun sommet enregistré',
  'empty.noSavedMatch': 'Aucun sommet enregistré ne correspond',
  'empty.noNamed': 'Aucun sommet nommé ici',
  'empty.noSummits': 'Aucun sommet ne correspond',
  'empty.noSavedBody': 'Ouvrez un sommet et appuyez sur le signet pour l’enregistrer ici.',
  'empty.tryDifferent': 'Essayez un autre nom, une autre région ou une autre altitude.',
  'empty.unnamedBody': '{count} sommets sans nom correspondent à ces filtres. Ils sont sur la carte, ou vous pouvez les ajouter à la liste.',
  'empty.showAll': 'Afficher tous les sommets',
  'empty.showUnnamed': 'Afficher les sommets sans nom',
  'empty.reset': 'Réinitialiser les filtres',
  'peak.volcano': 'Volcan',
  'list.showMore': 'Afficher plus',
  'list.remaining': '{count} restants',
  'list.end': 'Fin des résultats · {count} {noun}',
  'routes.activity.aria': 'Filtrer les itinéraires par activité',
  'routes.option.all': 'Tous les itinéraires',
  'routes.option.rock': 'Roche',
  'routes.option.ice': 'Glace',
  'routes.option.mixed': 'Mixte',
  'routes.option.ski': 'Ski',
  'routes.option.mountaineering': 'Alpinisme',
  'routes.option.title.all': 'Afficher tous les types d’itinéraires',
  'routes.option.title.rock': 'Escalade rocheuse',
  'routes.option.title.ice': 'Escalade sur glace',
  'routes.option.title.mixed': 'Escalade mixte',
  'routes.option.title.ski': 'Ski hors-piste',
  'routes.option.title.mountaineering': 'Alpinisme',
  'routes.region.title': 'Filtrer les itinéraires par province ou territoire',
  'routes.grade.title': 'Filtrer les itinéraires par cotation',
  'routes.grade.all': 'Toutes les cotations',
  'routes.road.title.on': 'Afficher tous les sentiers et itinéraires',
  'routes.road.title.off': 'Afficher seulement les sentiers et itinéraires à moins de 1 km d’une route',
  'routes.road.label': 'Accès routier',
  'routes.nearMe.title.on': 'Arrêter le tri des itinéraires par distance',
  'routes.nearMe.title.off': 'Trier les itinéraires par distance depuis votre position',
  'routes.loading': 'Chargement des itinéraires…',
  'routes.loadingBody': 'Lecture des itinéraires d’escalade, de ski et de montagne depuis OpenStreetMap.',
  'routes.error': 'Les itinéraires n’ont pas pu être chargés',
  'routes.errorBody': 'Vérifiez votre connexion et rechargez la page.',
  'routes.empty': 'Aucun itinéraire ne correspond',
  'routes.emptyBody': 'Essayez un autre nom, une autre activité, une autre cotation ou une autre région.',
  'routes.reset': 'Réinitialiser les filtres d’itinéraires',
  'routes.near': 'Près de {name}',
  'footer.data': 'Données',
  'grade.noGrade': 'Cotation non indiquée',
  'grade.group.rock': 'Roche',
  'grade.group.ice': 'Glace',
  'grade.group.mixed': 'Mixte',
  'grade.group.ski': 'Ski',
  'grade.group.mountaineering': 'Alpin',
  'detail.summitProfile': 'Profil du sommet',
  'detail.routeProfile': 'Profil de l’itinéraire',
  'detail.trailProfile': 'Profil du sentier',
  'detail.saveSummit': 'Enregistrer le sommet',
  'detail.saveTrail': 'Enregistrer le sentier',
  'detail.removeSaved': 'Retirer des enregistrés',
  'detail.saveAria': 'Enregistrer {name}',
  'detail.removeSavedAria': 'Retirer {name} des sommets enregistrés',
  'detail.removeSavedTrailAria': 'Retirer {name} des sentiers enregistrés',
  'detail.copy': 'Copier le lien de ce sommet',
  'detail.copyAria': 'Copier le lien de {name}',
  'detail.copied': 'Lien copié',
  'detail.closeSummit': 'Fermer le profil du sommet',
  'detail.closeRoute': 'Fermer le profil de l’itinéraire',
  'detail.photoSource': 'Voir la source de la photo de {name}',
  'detail.photoSourcePeak': 'Voir la source de la photo de {name}',
  'detail.altAria': 'Altitude {m} mètres, {ft} pieds',
  'detail.sunAria': 'Lever et coucher du soleil aujourd’hui à votre heure locale',
  'detail.sunrise': 'Lever',
  'detail.sunset': 'Coucher',
  'detail.daylight': 'Durée du jour',
  'detail.polarDay': 'Jour polaire',
  'detail.polarNight': 'Nuit polaire',
  'detail.prominence': 'Proéminence',
  'detail.range': 'Chaîne',
  'detail.region': 'Région',
  'detail.type': 'Type',
  'detail.coordinates': 'Coordonnées',
  'detail.summit': 'Sommet',
  'detail.volcano': 'Volcan',
  'detail.about': 'À propos de {name}',
  'detail.readWiki': 'Lire sur Wikipédia',
  'detail.orbit': 'Orbiter autour',
  'detail.stopOrbit': 'Arrêter l’orbite',
  'detail.zoomCloser': 'Zoomer',
  'detail.routesNearby': 'Itinéraires à proximité',
  'detail.finding': 'Recherche de sentiers et d’itinéraires près de ce sommet…',
  'detail.trailsError': 'Les sentiers et itinéraires n’ont pas pu être chargés. Réessayez.',
  'detail.noTrails': 'Aucun sentier ni itinéraire cartographié à moins de 15 km.',
  'detail.activity.all': 'Tous',
  'detail.activity.hike': 'Randonnée',
  'detail.activity.rock': 'Roche',
  'detail.activity.ice': 'Glace',
  'detail.activity.mixed': 'Mixte',
  'detail.activity.ski': 'Ski',
  'detail.activity.mountaineering': 'Alpinisme',
  'detail.showAllRoutes': 'Afficher tous les itinéraires',
  'detail.showActivity': 'Afficher les itinéraires : {activity}',
  'detail.grade': 'Cotation',
  'detail.allGrades': 'Toutes les cotations',
  'detail.noGrade': 'Cotation non indiquée',
  'detail.summitOnly': 'Sommet seulement',
  'detail.saved': 'Enregistrés',
  'detail.onMap': 'Sur la carte',
  'detail.showMap': 'Afficher la carte',
  'detail.summitOnlyTitleOn': 'Afficher tous les sentiers à proximité',
  'detail.summitOnlyTitleOff': 'Afficher seulement les sentiers qui atteignent le sommet',
  'detail.savedTitleOn': 'Afficher tous les itinéraires à proximité',
  'detail.savedTitleOff': 'Afficher seulement les itinéraires enregistrés',
  'detail.trailsOnTitleOn': 'Masquer les sentiers sur la carte',
  'detail.trailsOnTitleOff': 'Afficher les sentiers sur la carte',
  'detail.noSavedNearby': 'Aucun itinéraire enregistré à moins de 15 km. Appuyez sur le signet d’un itinéraire pour l’enregistrer.',
  'detail.noActivity': 'Aucun itinéraire {saved}de ce type à moins de 15 km.',
  'detail.noGradeMatch': 'Aucun itinéraire {saved}ne correspond à cette cotation près de ce sommet.',
  'detail.noReach': 'Aucun sentier ni itinéraire cartographié n’atteint ce sommet. Désactivez « Sommet seulement » pour voir les itinéraires à proximité.',
  'detail.showingReach': 'Sentiers et itinéraires qui atteignent le sommet (à moins de 250 m).',
  'detail.more': '+{count} de plus sur la carte. Sélectionnez une ligne de sentier ou un point d’itinéraire pour l’ouvrir.',
  'detail.source': 'Sentiers et itinéraires d’OpenStreetMap et OpenBeta · itinéraires à moins de 15 km',
  'detail.nearbySummits': 'Sommets à proximité',
  'detail.summitTag': 'Sommet',
  'detail.savedRouteAria': 'Itinéraire enregistré',
  'detail.nearest': 'plus proche',
  'detail.away': 'd’ici',
  'trail.place': 'Près de {peak}, {region}',
  'trail.reachesSummit': 'Atteint le sommet',
  'trail.ways': '{count} {noun} cartographiés',
  'trail.waysOne': '1 tronçon cartographié',
  'trail.waysMany': '{count} tronçons cartographiés',
  'trail.fromSummit': 'Du sommet',
  'trail.nearestPoint': 'Point le plus proche',
  'trail.totalLength': 'Longueur totale',
  'trail.trailLength': 'Longueur du sentier',
  'trail.routeLength': 'Longueur de l’itinéraire',
  'trail.estTime': 'Temps estimé · aller simple',
  'trail.grade': 'Cotation',
  'trail.type': 'Type',
  'trail.activity': 'Activité',
  'trail.nearestSummit': 'Sommet le plus proche',
  'trail.range': 'Chaîne',
  'trail.region': 'Région',
  'trail.surface': 'Surface',
  'trail.official': 'Itinéraire officiel',
  'trail.difficulty': 'Difficulté',
  'trail.trailGrade': 'Cotation du sentier',
  'trail.style': 'Style',
  'trail.pitches': 'Longueurs',
  'trail.direction': 'Sens',
  'trail.oneWay': 'Sens unique',
  'trail.length': 'Longueur',
  'trail.elevationGain': 'Dénivelé positif',
  'trail.routeRef': 'Réf. de l’itinéraire',
  'trail.routeNetwork': 'Réseau d’itinéraires',
  'trail.roadAccess': 'Accès routier',
  'trail.access': 'Accès',
  'trail.closestPoint': 'Point le plus proche',
  'trail.about': 'À propos de cet itinéraire',
  'trail.gradeSource': 'Source de la cotation :',
  'trail.skiTerrain': 'Terrain de ski',
  'trail.skiArea': 'Secteur de ski mis en évidence',
  'trail.bowl': 'Cuvette mise en évidence',
  'trail.bowlFallback': 'Une large cuvette autour de l’itinéraire est mise en évidence sur la carte.',
  'trail.oneWayDescent': 'Cet itinéraire est marqué comme une descente à sens unique.',
  'trail.descentSections': 'Sections de descente',
  'trail.mapped': '{count} cartographiées',
  'trail.noneMapped': 'Aucune cartographiée',
  'trail.descentRun': 'Piste de descente',
  'trail.noDescents': 'Aucune piste de descente distincte n’est cartographiée près de cet itinéraire. La cuvette mise en évidence montre son terrain.',
  'trail.walk': 'Parcourir en satellite',
  'trail.stopWalk': 'Arrêter',
  'trail.walkTitleOn': 'Arrêter la marche sur ce sentier',
  'trail.walkTitleOff': 'Parcourir ce sentier du début à la fin en vue satellite',
  'trail.back': 'Retour au sommet',
  'trail.mountainProject': 'Voir sur Mountain Project',
  'trail.photoAlt': '{name} près de {peak}',
  'trail.noRoad': 'Aucune route à moins de 1 km',
  'trail.atRoad': 'Oui · au bord d’une route',
  'trail.withinRoad': 'Oui · à moins de 1 km d’une route',
  'trail.fromRoad': 'Oui · à {metres} m d’une route',
  'trail.foot': 'À pied',
  'trail.bicycle': 'Vélo',
  'trail.horse': 'Cheval',
  'trail.network.iwn': 'Itinéraire international',
  'trail.network.nwn': 'Itinéraire national',
  'trail.network.rwn': 'Itinéraire régional',
  'trail.network.lwn': 'Itinéraire local',
  'trail.noLength': 'longueur non indiquée',
  'trail.statsHike': '{distance} du sommet, {length} de long, environ {time} aller simple, difficulté {level}',
  'trail.statsHikeNoLength': '{distance} du sommet, longueur non indiquée, difficulté {level}',
  'trail.statsRoute': '{distance} du sommet, cotation {grade}, {length}',
  'map.aria': 'Carte 3D des sommets',
  'map.loading': 'Chargement de la carte',
  'map.error': 'La carte 3D n’a pas pu démarrer. WebGL est peut-être désactivé dans ce navigateur.',
  'map.noMatch': 'Aucun sommet ne correspond',
  'map.noMatchBody': 'Modifiez votre recherche ou vos filtres pour revoir des sommets.',
  'map.reset': 'Réinitialiser les filtres',
  'map.explore': 'Explorer les sommets',
  'map.satellite': 'Satellite',
  'map.toMap': 'Passer en vue carte',
  'map.toSatellite': 'Passer en vue satellite',
  'map.random': 'Sommet aléatoire',
  'map.randomTitle': 'Voler vers un sommet aléatoire dans les résultats actuels',
  'map.hint': 'Glissez pour pivoter · Molette pour zoomer · Cliquez un sommet',
  'map.legend': 'Altitude',
  'map.legendAria': 'Légende des couleurs d’altitude',
  'map.imagery': 'Imagerie :',
  'map.relief': 'Relief :',
  'map.controls': 'Contrôles de la carte',
  'map.overview': 'Afficher tout le Canada',
  'map.overviewAria': 'Vue d’ensemble',
  'map.3dOff': 'La 3D est désactivée en qualité Légère',
  'map.flat': 'Passer en carte plate',
  'map.3d': 'Passer en relief 3D',
  'map.resetNorth': 'Réorienter au nord',
  'map.quality': 'Qualité de rendu',
  'map.qualityTitle': 'Qualité de rendu : {title}',
  'map.auto': 'Auto',
  'map.autoOn': 'Auto ({label} sur cet appareil)',
  'map.autoOption': 'Auto · {label}',
  'map.forDevice': 'Pour cet appareil : {hint}',
  'map.zoomIn': 'Zoom avant',
  'map.zoomOut': 'Zoom arrière',
  'quality.high': 'Élevée',
  'quality.balanced': 'Équilibrée',
  'quality.lite': 'Légère',
  'quality.high.hint': '3D complète, ombrage du relief, toutes les étiquettes',
  'quality.balanced.hint': 'Relief 3D, moins d’étiquettes, moins de détails',
  'quality.lite.hint': 'Carte plate, sans ombrage du relief, la plus rapide',
  'near.error.unavailable': 'La localisation n’est pas disponible dans ce navigateur.',
  'near.error.denied': 'L’accès à la position a été refusé.',
  'near.error.failed': 'Impossible de trouver votre position.',
};

const DICTIONARIES: Record<Language, Record<string, string>> = { en: EN, fr: FR };

const KIND_FR: Record<string, string> = {
  'Rock route': 'Voie rocheuse',
  'Ice route': 'Voie de glace',
  'Mixed route': 'Voie mixte',
  'Ski tour': 'Randonnée à ski',
  'Ski run': 'Piste de ski',
  'Mountaineering route': 'Itinéraire d’alpinisme',
  Path: 'Sentier',
  Track: 'Piste',
  Footpath: 'Sentier piéton',
  Steps: 'Escaliers',
  Bridleway: 'Sentier équestre',
  Trail: 'Sentier',
  Route: 'Itinéraire',
};

const ACTIVITY_EN: Record<string, string> = {
  hike: 'Hiking',
  rock: 'Rock climbing',
  ice: 'Ice climbing',
  mixed: 'Mixed climbing',
  ski: 'Backcountry skiing',
  mountaineering: 'Mountaineering',
  Hiking: 'Hiking',
  'Rock climbing': 'Rock climbing',
  'Ice climbing': 'Ice climbing',
  'Mixed climbing': 'Mixed climbing',
  'Backcountry skiing': 'Backcountry skiing',
  Mountaineering: 'Mountaineering',
};

const ACTIVITY_FR: Record<string, string> = {
  hike: 'Randonnée',
  rock: 'Escalade rocheuse',
  ice: 'Escalade sur glace',
  mixed: 'Escalade mixte',
  ski: 'Ski hors-piste',
  mountaineering: 'Alpinisme',
  Hiking: 'Randonnée',
  'Rock climbing': 'Escalade rocheuse',
  'Ice climbing': 'Escalade sur glace',
  'Mixed climbing': 'Escalade mixte',
  'Backcountry skiing': 'Ski hors-piste',
  Mountaineering: 'Alpinisme',
};

const LEVEL_FR: Record<string, string> = {
  Novice: 'Novice',
  Easy: 'Facile',
  Intermediate: 'Intermédiaire',
  Moderate: 'Modérée',
  Advanced: 'Avancé',
  Hard: 'Difficile',
  Expert: 'Expert',
  Freeride: 'Freeride',
  'Very hard': 'Très difficile',
};

const DIFFICULTY_FR: Record<string, string> = {
  Hiking: 'Randonnée',
  'Mountain hike': 'Randonnée en montagne',
  'Demanding mountain hike': 'Randonnée exigeante en montagne',
  'Alpine hike': 'Randonnée alpine',
  'Demanding alpine hike': 'Randonnée alpine exigeante',
  'Difficult alpine hike': 'Randonnée alpine difficile',
};

const STYLE_FR: Record<string, string> = {
  Sport: 'Sport',
  Trad: 'Trad',
  Ice: 'Glace',
  Mixed: 'Mixte',
  Bouldering: 'Bloc',
  'Top rope': 'Moulinette',
  'Multi-pitch': 'Grande voie',
  Bolted: 'Équipé',
  'Sport and trad': 'Sport et trad',
  Backcountry: 'Hors-piste',
  Patrolled: 'Surveillé',
  'Ski tour': 'Randonnée à ski',
  Groomed: 'Damé',
  Classic: 'Classique',
  Skating: 'Pas de patin',
  Snowshoe: 'Raquette',
};

const SURFACE_FR: Record<string, string> = {
  ground: 'Sol',
  gravel: 'Gravier',
  'fine gravel': 'Gravier fin',
  paved: 'Pavé',
  asphalt: 'Asphalte',
  dirt: 'Terre',
  rock: 'Roche',
  grass: 'Herbe',
  sand: 'Sable',
  wood: 'Bois',
  concrete: 'Béton',
  unpaved: 'Non pavé',
  compacted: 'Compacté',
  cobblestone: 'Pavés',
  snow: 'Neige',
  ice: 'Glace',
  earth: 'Terre',
  mud: 'Boue',
  stone: 'Pierre',
};

const ACCESS_FR: Record<string, string> = {
  private: 'Privé',
  permit: 'Permis',
  no: 'Interdit',
  yes: 'Autorisé',
  destination: 'Accès riverain',
  customers: 'Clients seulement',
  permissive: 'Toléré',
  designated: 'Désigné',
  dismount: 'Descendre',
  unknown: 'Inconnu',
};

export function readLanguage(): Language {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('lang');
    if (fromUrl === 'fr' || fromUrl === 'en') return fromUrl;
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'fr' || saved === 'en') return saved;
  } catch {
    /* Storage may be blocked in private mode. */
  }
  return 'en';
}

export function saveLanguage(lang: Language) {
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* Storage may be blocked in private mode. */
  }
}

interface I18nValue {
  lang: Language;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => {
    const initial = readLanguage();
    setNumberLocale(initial);
    return initial;
  });

  useEffect(() => {
    setNumberLocale(lang);
    document.documentElement.lang = lang === 'fr' ? 'fr' : 'en';
    saveLanguage(lang);
  }, [lang]);

  const applyLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('lang')) {
        url.searchParams.set('lang', next);
        window.history.replaceState(null, '', url.toString());
      }
    } catch {
      /* History may be blocked in some embeds. */
    }
  }, []);
  const setLang = useCallback((next: Language) => applyLang(next), [applyLang]);
  const toggleLang = useCallback(
    () => setLangState((current) => {
      const next: Language = current === 'en' ? 'fr' : 'en';
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('lang')) {
          url.searchParams.set('lang', next);
          window.history.replaceState(null, '', url.toString());
        }
      } catch {
        /* History may be blocked in some embeds. */
      }
      return next;
    }),
    [],
  );
  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      let text = DICTIONARIES[lang][key] ?? EN[key] ?? key;
      if (vars) {
        for (const [name, value] of Object.entries(vars)) {
          text = text.replaceAll(`{${name}}`, String(value));
        }
      }
      return text;
    },
    [lang],
  );

  const value = useMemo(() => ({ lang, setLang, toggleLang, t }), [lang, setLang, toggleLang, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside I18nProvider');
  return value;
}

export function kindLabel(kind: string, lang: Language): string {
  return lang === 'fr' ? (KIND_FR[kind] ?? kind) : kind;
}

export function activityLabel(activity: string, lang: Language): string {
  if (lang === 'fr') return ACTIVITY_FR[activity] ?? activity;
  return ACTIVITY_EN[activity] ?? activity;
}

export function levelLabel(level: string, lang: Language): string {
  return lang === 'fr' ? (LEVEL_FR[level] ?? level) : level;
}

export function difficultyLabel(value: string, lang: Language): string {
  return lang === 'fr' ? (DIFFICULTY_FR[value] ?? value) : value;
}

export function styleLabel(value: string, lang: Language): string {
  if (lang !== 'fr') return value;
  return value
    .split(' · ')
    .map((part) => STYLE_FR[part] ?? part)
    .join(' · ');
}

export function surfaceLabel(value: string, lang: Language): string {
  if (lang !== 'fr') return value;
  return value
    .split(';')
    .map((part) => {
      const clean = part.trim().replace(/_/g, ' ');
      return SURFACE_FR[clean.toLowerCase()] ?? clean;
    })
    .join(' / ');
}

export function accessValueLabel(value: string, lang: Language): string {
  if (lang !== 'fr') return value;
  const clean = value.trim().replace(/_/g, ' ');
  return ACCESS_FR[clean.toLowerCase()] ?? clean;
}

export function networkLabel(value: string, lang: Language): string {
  const key = `trail.network.${value}`;
  if (lang === 'fr') return FR[key] ?? value.charAt(0).toUpperCase() + value.slice(1);
  return EN[key] ?? value.charAt(0).toUpperCase() + value.slice(1);
}

export function qualityLabel(profile: 'high' | 'balanced' | 'lite', lang: Language): { label: string; hint: string } {
  const dict = DICTIONARIES[lang];
  return { label: dict[`quality.${profile}`] ?? profile, hint: dict[`quality.${profile}.hint`] ?? '' };
}
