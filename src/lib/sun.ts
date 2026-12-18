export interface SunTimes {
  sunrise: Date | null;
  sunset: Date | null;
  daylightMinutes: number | null;
  polar: 'day' | 'night' | null;
}

/**
 * Approximate sunrise and sunset for one calendar day at a latitude and
 * longitude, using the NOAA solar position equations. Times are returned as
 * absolute instants, so the browser can show them in the viewer's time zone.
 */
export function getSunTimes(lat: number, lon: number, date = new Date()): SunTimes {
  const rad = Math.PI / 180;
  const year = date.getFullYear();
  const month = date.getMonth();
  const dayOfYear = Math.floor((Date.UTC(year, month, date.getDate()) - Date.UTC(year, 0, 0)) / 86400000);
  const gamma = (2 * Math.PI * (dayOfYear - 1)) / 365;

  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const zenith = 90.833 * rad;
  const cosHour = (Math.cos(zenith) - Math.sin(lat * rad) * Math.sin(decl)) / (Math.cos(lat * rad) * Math.cos(decl));

  if (cosHour > 1) {
    return { sunrise: null, sunset: null, daylightMinutes: 0, polar: 'night' };
  }
  if (cosHour < -1) {
    return { sunrise: null, sunset: null, daylightMinutes: 1440, polar: 'day' };
  }

  const hourAngle = Math.acos(cosHour) / rad;
  const noonUtcMinutes = 720 - 4 * lon - eqTime;
  const sunriseUtcMinutes = noonUtcMinutes - 4 * hourAngle;
  const sunsetUtcMinutes = noonUtcMinutes + 4 * hourAngle;
  const baseUtc = Date.UTC(year, month, date.getDate());

  return {
    sunrise: new Date(baseUtc + sunriseUtcMinutes * 60000),
    sunset: new Date(baseUtc + sunsetUtcMinutes * 60000),
    daylightMinutes: Math.round(sunsetUtcMinutes - sunriseUtcMinutes),
    polar: null,
  };
}

export function fmtSunTime(date: Date | null): string {
  if (!date) return '—';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function fmtDaylight(minutes: number | null): string {
  if (minutes == null) return '—';
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return `${hours}h ${String(rest).padStart(2, '0')}m`;
}
