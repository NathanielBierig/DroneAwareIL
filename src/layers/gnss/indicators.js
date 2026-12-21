// Candidate interference indicators beyond NIC/NACp, for the classification
// research (docs/superpowers/specs/2026-11-25-gnss-classification-design.md).
// Pure functions, no I/O. Everything here is an INDICATOR of abnormal reported
// navigation data. None of it says why the data is abnormal.

/** Round a coordinate pair to a grid key (decimals = 5 is about 1 m). */
export function positionKey(lat, lon, decimals = 5) {
  const k = 10 ** decimals;
  return `${Math.round(lat * k)},${Math.round(lon * k)}`;
}

/**
 * Identical reported positions shared by several different aircraft on one
 * day. Real aircraft almost never report the same position to the metre, so a
 * fixed point many aircraft are "at" is the signature of a spoofed-to place
 * (OPSGROUP: spoofed positions pile up on fixed points such as airports).
 * Only airborne reports count (altitude at or above minAltFt) so that
 * aircraft parked at one gate do not count.
 *
 * @param {{icao: string, lat: number, lon: number, altFt: number|null}[]} rows
 * @returns {{points: number, aircraft: number, maxAircraft: number,
 *   top: {key: string, aircraft: number}[]}}
 */
export function sharedPositions(rows, options = {}) {
  const hits = sharedPositionClusters(rows, options);
  const all = new Set();
  for (const h of hits) for (const icao of h.set) all.add(icao);
  return {
    points: hits.length,
    aircraft: all.size,
    maxAircraft: hits[0]?.aircraft ?? 0,
    top: hits.slice(0, 3).map(({ key, aircraft }) => ({ key, aircraft })),
  };
}

/** Hour of day (UTC) of a row: its `hour`, else derived from `t` (epoch seconds). */
export function rowHour(r) {
  if (Number.isInteger(r.hour)) return r.hour;
  return Number.isFinite(r.t) ? Math.floor(r.t / 3600) % 24 : null;
}

/**
 * Every fixed point (see sharedPositions) with its position, the hours of day
 * it was reported in and its altitude spread, largest first. `set` holds the
 * aircraft ids for in-process use only: never store or publish it.
 *
 * @returns {{key: string, lat: number, lon: number, aircraft: number,
 *   hours: number, altLoFt: number, altHiFt: number, set: Set<string>}[]}
 */
export function sharedPositionClusters(
  rows,
  {
    minAircraft = 3,
    minAltFt = 1000,
    decimals = 5,
    minAltSpreadFt = 8000,
  } = {},
) {
  // Aircraft on one instrument approach also share exact coordinates
  // (position decoding is quantised to a few metres) but at similar
  // altitudes. A fixed point that aircraft at very different altitudes all
  // report is not a flight path, so an altitude spread is required.
  const byKey = new Map();
  for (const r of rows) {
    if (r.altFt == null || r.altFt < minAltFt) continue;
    const key = positionKey(r.lat, r.lon, decimals);
    let b = byKey.get(key);
    if (!b)
      byKey.set(
        key,
        (b = {
          lat: r.lat,
          lon: r.lon,
          set: new Set(),
          hours: new Set(),
          lo: Infinity,
          hi: -Infinity,
        }),
      );
    b.set.add(r.icao);
    const hour = rowHour(r);
    if (hour != null) b.hours.add(hour);
    if (r.altFt < b.lo) b.lo = r.altFt;
    if (r.altFt > b.hi) b.hi = r.altFt;
  }
  const k = 10 ** decimals;
  return [...byKey.entries()]
    .filter(
      ([, b]) => b.set.size >= minAircraft && b.hi - b.lo >= minAltSpreadFt,
    )
    .map(([key, b]) => ({
      key,
      lat: Math.round(b.lat * k) / k,
      lon: Math.round(b.lon * k) / k,
      aircraft: b.set.size,
      hours: b.hours.size,
      altLoFt: b.lo,
      altHiFt: b.hi,
      set: b.set,
    }))
    .sort((x, y) => y.aircraft - x.aircraft);
}

/**
 * Every jump landing bin (see jumpAttractors) with its centre and the hours it
 * was hit in, largest first. Jumps need `t` (epoch seconds) or `hour`.
 *
 * @returns {{lat: number, lon: number, aircraft: number, hours: number}[]}
 */
export function jumpClusters(jumps, { binDeg = 0.01, minAircraft = 3 } = {}) {
  const bins = new Map();
  for (const j of jumps) {
    const bi = Math.round(j.toLat / binDeg);
    const bj = Math.round(j.toLon / binDeg);
    const key = `${bi},${bj}`;
    let b = bins.get(key);
    if (!b)
      bins.set(
        key,
        (b = {
          lat: bi * binDeg,
          lon: bj * binDeg,
          set: new Set(),
          hours: new Set(),
        }),
      );
    b.set.add(j.icao);
    const hour = rowHour(j);
    if (hour != null) b.hours.add(hour);
  }
  return [...bins.values()]
    .filter((b) => b.set.size >= minAircraft)
    .map((b) => ({
      lat: +b.lat.toFixed(3),
      lon: +b.lon.toFixed(3),
      aircraft: b.set.size,
      hours: b.hours.size,
    }))
    .sort((x, y) => y.aircraft - x.aircraft);
}

/**
 * Where different aircraft's jumps LAND. Bins of binDeg degrees (0.01 is about
 * 1 km). A bin that several aircraft jumped into on one day is an attractor.
 *
 * @param {{icao: string, toLat: number, toLon: number}[]} jumps
 * @returns {{jumps: number, aircraft: number, attractorBins: number,
 *   attractorAircraft: number, maxAircraft: number,
 *   top: {lat: number, lon: number, aircraft: number}[]}}
 */
export function jumpAttractors(jumps, { binDeg = 0.01, minAircraft = 3 } = {}) {
  const bins = new Map();
  const everyone = new Set();
  for (const j of jumps) {
    everyone.add(j.icao);
    const bi = Math.round(j.toLat / binDeg);
    const bj = Math.round(j.toLon / binDeg);
    const key = `${bi},${bj}`;
    let b = bins.get(key);
    if (!b)
      bins.set(
        key,
        (b = { lat: bi * binDeg, lon: bj * binDeg, set: new Set() }),
      );
    b.set.add(j.icao);
  }
  const hits = [...bins.values()].filter((b) => b.set.size >= minAircraft);
  const inHits = new Set();
  for (const h of hits) for (const icao of h.set) inHits.add(icao);
  hits.sort((a, b) => b.set.size - a.set.size);
  return {
    jumps: jumps.length,
    aircraft: everyone.size,
    attractorBins: hits.length,
    attractorAircraft: inHits.size,
    maxAircraft: hits[0]?.set.size ?? 0,
    top: hits.slice(0, 3).map((h) => ({
      lat: +h.lat.toFixed(3),
      lon: +h.lon.toFixed(3),
      aircraft: h.set.size,
    })),
  };
}

/**
 * Sort aircraft of one day into jam-like and spoof-like evidence.
 * - lowAccuracy: some report had low NIC or NACp (what the layer uses).
 * - jumpGoodAccuracy: a position jump whose two reports both claimed good
 *   accuracy. The accuracy indicator is blind to this one.
 * - jumpAny: any position jump.
 * These are indicator groups, not causes.
 *
 * @param {Set<string>} aircraft every aircraft seen
 * @param {Set<string>} lowAccuracy
 * @param {Set<string>} jumpAny
 * @param {Set<string>} jumpGoodAccuracy
 */
export function aircraftGroups(
  aircraft,
  lowAccuracy,
  jumpAny,
  jumpGoodAccuracy,
) {
  const out = {
    aircraft: aircraft.size,
    neither: 0,
    lowAccuracyOnly: 0,
    jumpOnly: 0,
    both: 0,
    jumpGoodAccuracy: jumpGoodAccuracy.size,
  };
  for (const icao of aircraft) {
    const low = lowAccuracy.has(icao);
    const jump = jumpAny.has(icao);
    if (low && jump) out.both++;
    else if (low) out.lowAccuracyOnly++;
    else if (jump) out.jumpOnly++;
    else out.neither++;
  }
  return out;
}

/**
 * Per-cell percent of aircraft reporting low accuracy, GPSJam-style: one bad
 * aircraft is discounted. Returns null below minAircraft (never "clear").
 */
export function cellPercent(total, bad, minAircraft = 10) {
  if (total < minAircraft) return null;
  return (100 * Math.max(0, bad - 1)) / total;
}

/** Median of a numeric list, or null when empty. */
export function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * "Unusual for this area" (v2): a cell-day is unusual when its percent is at
 * least `excess` percentage points above that cell's own median over reference
 * days. A cell with fewer than minRefDays reference values has no baseline and
 * returns 'no-baseline' (not "normal").
 *
 * @param {number|null} percent today's percent for the cell, null when thin
 * @param {number[]} reference the cell's percents on reference days
 * @returns {'unusual'|'usual'|'thin'|'no-baseline'}
 */
export function unusualVsBaseline(
  percent,
  reference,
  { excess = 15, minRefDays = 3 } = {},
) {
  if (percent == null) return 'thin';
  if (reference.length < minRefDays) return 'no-baseline';
  return percent - median(reference) >= excess ? 'unusual' : 'usual';
}

/** Wilson 95% interval for a proportion. */
export function wilson(k, n, z = 1.96) {
  if (n === 0) return { p: null, lo: null, hi: null };
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const h = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return { p, lo: (c - h) / d, hi: (c + h) / d };
}
