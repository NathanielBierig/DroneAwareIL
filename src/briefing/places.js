import { REGION_BBOX, inRegion } from '../config/region.js';

/** Civil cities and towns, as quick choices. Plain place names only. */
export const PLACES = Object.freeze([
  { id: 'tel-aviv', name: 'Tel Aviv', lat: 32.0853, lon: 34.7818 },
  { id: 'haifa', name: 'Haifa', lat: 32.794, lon: 34.9896 },
  { id: 'jerusalem', name: 'Jerusalem', lat: 31.7683, lon: 35.2137 },
  { id: 'beer-sheva', name: "Be'er Sheva", lat: 31.253, lon: 34.7915 },
  { id: 'eilat', name: 'Eilat', lat: 29.5577, lon: 34.9519 },
  { id: 'tiberias', name: 'Tiberias', lat: 32.7959, lon: 35.5312 },
  { id: 'nahariya', name: 'Nahariya', lat: 33.0058, lon: 35.0941 },
]);

const NUMBER = /^-?\d+(?:\.\d+)?$/;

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
      error:
        'Enter latitude and longitude as decimal numbers, such as 32.0853 and 34.7818.',
    };
  const lat = Number(a);
  const lon = Number(b);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180)
    return {
      error: 'Latitude must be within 90 and longitude within 180 degrees.',
    };
  if (!inRegion(lat, lon))
    return {
      error: `Outside the coverage region (${REGION_BBOX.south} to ${REGION_BBOX.north} N, ${REGION_BBOX.west} to ${REGION_BBOX.east} E). There is no data here.`,
    };
  return { lat, lon };
}
