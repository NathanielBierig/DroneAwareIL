// Position-jump detection: a spoofing-like indicator, independent of NIC/NACp.
//
// A jump is a pair of consecutive ADS-B positions of one aircraft that no
// aircraft could fly: faster than JUMP_MIN_SPEED_MS and farther than
// JUMP_MIN_KM, within JUMP_MAX_DT_S. It says the reported position changed
// implausibly, not why: a spoofing source, a receiver fault or a bad
// decode all look the same. The cluster of jump endpoints is what carries
// meaning (see store.attractors).

/** 700 m/s is about 1,360 kt, beyond any civil aircraft and most fighters. */
export const JUMP_MIN_SPEED_MS = 700;
/** Shorter hops are decode noise, not relocation. */
export const JUMP_MIN_KM = 10;
/** Pairs further apart in time are not treated as consecutive. */
export const JUMP_MAX_DT_S = 300;

const EARTH_RADIUS_M = 6_371_000;
const RAD = Math.PI / 180;

/** Great-circle distance in metres. */
export function haversineMeters(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * RAD;
  const dLon = (lon2 - lon1) * RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

/**
 * Walk one aircraft's trace and report its consecutive ADS-B pairs and jumps.
 * Point layout: [offsetSec, lat, lon, alt, gs, track, flags, vrate, detail, type, ...].
 * Only pairs where both points are type `adsb_icao` count. A pair belongs to a
 * region when either end is inside it.
 *
 * @param {{icao: string, baseTs: number, points: unknown[][]}} trace
 * @param {(lat: number, lon: number) => string|null} regionOf
 * @returns {{icao: string,
 *   pairs: Map<string, {pairs: number}>,
 *   jumps: {icao: string, region: string, t: number, dt: number, km: number,
 *     speed: number, fromLat: number, fromLon: number, toLat: number,
 *     toLon: number, gs: number|null}[]}}
 */
export function detectJumps({ icao, baseTs, points }, regionOf) {
  const pairs = new Map();
  const jumps = [];
  let prev = null;
  for (const p of points) {
    const cur = { t: baseTs + p[0], lat: p[1], lon: p[2], gs: p[4], type: p[9] };
    const usable = Number.isFinite(cur.lat) && Number.isFinite(cur.lon);
    if (!usable) {
      prev = null;
      continue;
    }
    if (prev && cur.type === 'adsb_icao' && prev.type === 'adsb_icao') {
      const dt = cur.t - prev.t;
      if (dt > 0 && dt <= JUMP_MAX_DT_S) {
        const region =
          regionOf(prev.lat, prev.lon) ?? regionOf(cur.lat, cur.lon);
        if (region) {
          const entry = pairs.get(region) ?? { pairs: 0 };
          entry.pairs += 1;
          pairs.set(region, entry);
          const meters = haversineMeters(prev.lat, prev.lon, cur.lat, cur.lon);
          const speed = meters / dt;
          if (speed > JUMP_MIN_SPEED_MS && meters > JUMP_MIN_KM * 1000) {
            jumps.push({
              icao,
              region,
              t: cur.t,
              dt,
              km: meters / 1000,
              speed,
              fromLat: prev.lat,
              fromLon: prev.lon,
              toLat: cur.lat,
              toLon: cur.lon,
              gs: Number.isFinite(cur.gs) ? cur.gs : null,
            });
          }
        }
      }
    }
    prev = cur;
  }
  return { icao, pairs, jumps };
}
