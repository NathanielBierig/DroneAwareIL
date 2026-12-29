/**
 * Where each GPS satellite stands in a receiver's sky, from the broadcast
 * orbits (IS-GPS-200 user algorithm). A satellite low in the sky is always
 * weaker, so a signal can only be judged against its height.
 */
const GM = 3.986005e14;
const EARTH_RATE = 7.2921151467e-5;
const GPS_EPOCH = Date.UTC(1980, 0, 6);
const WEEK_S = 604_800;
/** Orbits are sent every two hours and hold for about four. */
const MAX_AGE_S = 4 * 3600;

const number = (text) => Number(text.trim().replace(/[Dd]/, 'e'));

/** @returns {Map<string, object[]>} orbits by satellite, healthy or not. */
export function readGpsOrbits(text) {
  const lines = text.split(/\r?\n/);
  const orbits = new Map();
  let lnav = true; // RINEX 4 names each record; RINEX 3 has only this one
  for (let i = 0; i < lines.length; i++) {
    if (lines[i][0] === '>') {
      lnav = /^> EPH G\d\d LNAV/.test(lines[i]);
      continue;
    }
    if (!lnav || !/^G\d\d \d{4} /.test(lines[i])) continue;
    const v = [];
    for (let k = 1; k <= 7; k++)
      for (let c = 0; c < 4; c++)
        v.push(number((lines[i + k] ?? '').slice(4 + 19 * c, 23 + 19 * c)));
    const satellite = lines[i].slice(0, 3);
    const orbit = {
      crs: v[1],
      deltaN: v[2],
      m0: v[3],
      cuc: v[4],
      e: v[5],
      cus: v[6],
      sqrtA: v[7],
      toe: v[8],
      cic: v[9],
      omega0: v[10],
      cis: v[11],
      i0: v[12],
      crc: v[13],
      omega: v[14],
      omegaDot: v[15],
      iDot: v[16],
      at: v[18] * WEEK_S + v[8],
      healthy: v[21] === 0,
    };
    if (!(orbit.sqrtA > 5000)) continue;
    if (!orbits.has(satellite)) orbits.set(satellite, []);
    orbits.get(satellite).push(orbit);
    i += 7;
  }
  return orbits;
}

function positionOf(o, gpsSeconds) {
  const t = gpsSeconds - o.at;
  const a = o.sqrtA ** 2;
  const m = o.m0 + (Math.sqrt(GM / a ** 3) + o.deltaN) * t;
  let e = m;
  for (let k = 0; k < 8; k++) e = m + o.e * Math.sin(e);
  const nu = Math.atan2(
    Math.sqrt(1 - o.e ** 2) * Math.sin(e),
    Math.cos(e) - o.e,
  );
  const phi = nu + o.omega;
  const s2 = Math.sin(2 * phi);
  const c2 = Math.cos(2 * phi);
  const u = phi + o.cus * s2 + o.cuc * c2;
  const r = a * (1 - o.e * Math.cos(e)) + o.crs * s2 + o.crc * c2;
  const inc = o.i0 + o.iDot * t + o.cis * s2 + o.cic * c2;
  const node = o.omega0 + (o.omegaDot - EARTH_RATE) * t - EARTH_RATE * o.toe;
  const x = r * Math.cos(u);
  const y = r * Math.sin(u);
  return [
    x * Math.cos(node) - y * Math.cos(inc) * Math.sin(node),
    x * Math.sin(node) + y * Math.cos(inc) * Math.cos(node),
    y * Math.sin(inc),
  ];
}

/** Earth-fixed position of a receiver and its "up" direction. */
export function receiverFrame({ lat, lon, heightM = 0 }) {
  const [p, l] = [(lat * Math.PI) / 180, (lon * Math.PI) / 180];
  const e2 = 6.69437999014e-3;
  const n = 6378137 / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
  const up = [
    Math.cos(p) * Math.cos(l),
    Math.cos(p) * Math.sin(l),
    Math.sin(p),
  ];
  return {
    up,
    at: [
      (n + heightM) * up[0],
      (n + heightM) * up[1],
      (n * (1 - e2) + heightM) * up[2],
    ],
  };
}

/** Height of every healthy GPS satellite above the horizon, in degrees. */
export function satelliteHeights(orbits, frame, atMs) {
  const seconds = (atMs - GPS_EPOCH) / 1000;
  const heights = new Map();
  for (const [satellite, list] of orbits) {
    let best = null;
    for (const o of list)
      if (!best || Math.abs(seconds - o.at) < Math.abs(seconds - best.at))
        best = o;
    if (!best?.healthy || Math.abs(seconds - best.at) > MAX_AGE_S) continue;
    const d = positionOf(best, seconds).map((v, k) => v - frame.at[k]);
    const dot = d[0] * frame.up[0] + d[1] * frame.up[1] + d[2] * frame.up[2];
    heights.set(satellite, (Math.asin(dot / Math.hypot(...d)) * 180) / Math.PI);
  }
  return heights;
}
