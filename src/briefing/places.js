import { REGION_BBOX, inRegion } from '../config/region.js';
import { getLocale, t } from './i18nText.js';
import { SEARCH_PLACES } from './searchPlaces.js';

/** A place's name in the active locale: Hebrew where one is given. */
export const placeName = (place) =>
  getLocale() === 'he' && place.he ? place.he : place.name;

/** Civil cities and towns, as quick choices. Plain place names only. */
export const PLACES = Object.freeze([
  {
    id: 'tel-aviv',
    name: 'Tel Aviv',
    he: 'תל אביב',
    lat: 32.0853,
    lon: 34.7818,
  },
  { id: 'haifa', name: 'Haifa', he: 'חיפה', lat: 32.794, lon: 34.9896 },
  {
    id: 'jerusalem',
    name: 'Jerusalem',
    he: 'ירושלים',
    lat: 31.7683,
    lon: 35.2137,
  },
  {
    id: 'beer-sheva',
    name: "Be'er Sheva",
    he: 'באר שבע',
    lat: 31.253,
    lon: 34.7915,
  },
  { id: 'eilat', name: 'Eilat', he: 'אילת', lat: 29.5577, lon: 34.9519 },
  { id: 'tiberias', name: 'Tiberias', he: 'טבריה', lat: 32.7959, lon: 35.5312 },
  { id: 'nahariya', name: 'Nahariya', he: 'נהריה', lat: 33.0058, lon: 35.0941 },
]);

const NUMBER = /^-?\d+(?:\.\d+)?$/;

/** Two typed decimal numbers that are a point on Earth, or null. */
export function decimalSpot(latText, lonText) {
  const a = String(latText ?? '').trim();
  const b = String(lonText ?? '').trim();
  if (!NUMBER.test(a) || !NUMBER.test(b)) return null;
  const lat = Number(a);
  const lon = Number(b);
  return Math.abs(lat) > 90 || Math.abs(lon) > 180 ? null : { lat, lon };
}

/**
 * Parse typed coordinates. Returns `{lat, lon}` or `{error}`; never throws.
 * Only places inside the coverage region are accepted: outside it there is no
 * data, and a briefing would only say so.
 */
export function parseCoordinates(latText, lonText) {
  const a = String(latText ?? '').trim();
  const b = String(lonText ?? '').trim();
  if (!NUMBER.test(a) || !NUMBER.test(b))
    return {
      error: t(
        'Enter latitude and longitude as decimal numbers, such as 32.0853 and 34.7818.',
      ),
    };
  const lat = Number(a);
  const lon = Number(b);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180)
    return {
      error: t('Latitude must be within 90 and longitude within 180 degrees.'),
    };
  if (!inRegion(lat, lon))
    return {
      error: t(
        'Outside the coverage region ({south} to {north} N, {west} to {east} E). There is no data here.',
        {
          south: REGION_BBOX.south,
          north: REGION_BBOX.north,
          west: REGION_BBOX.west,
          east: REGION_BBOX.east,
        },
      ),
    };
  return { lat, lon };
}

const NEAR_PLACE_KM = 15;

/** Great-circle distance in km (haversine). */
function distanceKm(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

/**
 * A name for a clicked or typed spot: "Near Tel Aviv (4 km)" when a preset
 * place is within 15 km, else "Selected coordinates". Distances are rounded.
 */
export function describeSpot(lat, lon) {
  // A searched town arrives at its own point, to 4 decimals: call it by name.
  const searched = SEARCH_PLACES.find(
    (place) =>
      Math.abs(place.lat - lat) < 5e-5 && Math.abs(place.lon - lon) < 5e-5,
  );
  if (searched) return t('At {name}', { name: placeName(searched) });
  let best = null;
  for (const place of PLACES) {
    const km = distanceKm(lat, lon, place.lat, place.lon);
    if (!best || km < best.km) best = { place, km };
  }
  if (!best || best.km > NEAR_PLACE_KM) return t('Selected coordinates');
  const km = Math.round(best.km);
  const name = placeName(best.place);
  return km < 1
    ? t('At {name}', { name })
    : t('Near {name} ({km} km)', { name, km });
}
