import { msg } from '../i18n/index.js';

// What is going on around one spot on the map: the weather there now and the
// local headlines (the app's regional brief, the same one Cockpit shows). The
// brief is kept per spot for a few minutes.

const BRIEF_TTL_MS = 10 * 60_000;

const briefs = new Map();
/**
 * The regional brief for a spot: `{weather, articles, place, newsSource}`,
 * read with `load`, the app's regional service. A failed read is not kept,
 * so the next ask tries again.
 * @param {number} lat
 * @param {number} lon
 * @param {(lat: number, lon: number) => Promise<object>} load
 * @param {{force?: boolean}} [options] `force` reads again whatever is kept.
 */
export function regionalBrief(lat, lon, load, { force = false } = {}) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const kept = briefs.get(key);
  if (!force && kept && Date.now() - kept.at < BRIEF_TTL_MS)
    return kept.promise;
  const forget = () => {
    if (briefs.get(key)?.promise === promise) briefs.delete(key);
    return null;
  };
  const promise = Promise.resolve()
    .then(() => load(lat, lon))
    .then((brief) => brief ?? forget(), forget);
  briefs.set(key, { at: Date.now(), promise });
  if (briefs.size > 40) briefs.delete(briefs.keys().next().value);
  return promise;
}

// English compass points, which the UI shows through t().
const COMPASS = [
  msg('N'),
  msg('NE'),
  msg('E'),
  msg('SE'),
  msg('S'),
  msg('SW'),
  msg('W'),
  msg('NW'),
];
/** The compass point for a bearing in degrees. */
export function compassName(deg) {
  return COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

/** Title-case copy for a WMO weather code, and the icon that goes with it. */
export function weatherLook(code) {
  const value = Number(code);
  if (!Number.isFinite(value))
    return { label: msg('Conditions unknown'), icon: 'partly_cloudy_day' };
  if (value === 0) return { label: msg('Clear'), icon: 'sunny' };
  if (value <= 2)
    return { label: msg('Partly cloudy'), icon: 'partly_cloudy_day' };
  if (value === 3) return { label: msg('Overcast'), icon: 'cloud' };
  if (value === 45 || value === 48) return { label: msg('Fog'), icon: 'foggy' };
  if (value >= 51 && value <= 57)
    return { label: msg('Drizzle'), icon: 'rainy' };
  if (value >= 61 && value <= 67) return { label: msg('Rain'), icon: 'rainy' };
  if (value >= 71 && value <= 77)
    return { label: msg('Snow'), icon: 'weather_snowy' };
  if (value >= 80 && value <= 82)
    return { label: msg('Rain showers'), icon: 'rainy' };
  if (value >= 85 && value <= 86)
    return { label: msg('Snow showers'), icon: 'weather_snowy' };
  if (value >= 95) return { label: msg('Thunderstorm'), icon: 'thunderstorm' };
  return { label: msg('Mixed conditions'), icon: 'partly_cloudy_day' };
}
