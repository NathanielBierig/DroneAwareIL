/**
 * @module maps/outlineBasemap/geometry
 * @description Pure map geometry for the outline base map: web-mercator
 * pixels, and clipping and simplifying lines and rings. Used by the data
 * builder (`tools/basemap/build-outline-basemap.mjs`) and by the tile drawer
 * (`draw.js`). No renderer, no DOM.
 *
 * Points are `[lon, lat]` in degrees.
 */

const MAX_LAT = 85.0511287798;

/**
 * A point in "world pixels" at a zoom level: the whole web-mercator world is
 * `size * 2^level` pixels square, origin top-left.
 * @param {number} lon
 * @param {number} lat
 * @param {number} level
 * @param {number} size Tile size in pixels.
 */
export function worldPixel(lon, lat, level, size = 256) {
  const world = size * 2 ** level;
  const clamped = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
  const sin = Math.sin((clamped * Math.PI) / 180);
  return {
    x: ((lon + 180) / 360) * world,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * world,
  };
}

/** A point's pixel inside tile (tx, ty) at `level`; outside [0, size) when it is off the tile. */
export function tilePixel(lon, lat, tx, ty, level, size = 256) {
  const p = worldPixel(lon, lat, level, size);
  return { x: p.x - tx * size, y: p.y - ty * size };
}

const inside = (rect, [lon, lat]) =>
  lon >= rect.west &&
  lon <= rect.east &&
  lat >= rect.south &&
  lat <= rect.north;

/** Where the segment a-b crosses the line `axis = value` (axis 0: lon, 1: lat). */
function cross(a, b, axis, value) {
  const t = (value - a[axis]) / (b[axis] - a[axis]);
  const other = 1 - axis;
  const point = [0, 0];
  point[axis] = value;
  point[other] = a[other] + t * (b[other] - a[other]);
  return point;
}

/**
 * Clip a ring to a rectangle (Sutherland-Hodgman). Right for filling; the cut
 * can leave edges along the rectangle, which callers must not stroke.
 * @param {number[][]} ring
 * @param {{west: number, east: number, south: number, north: number}} rect
 * @returns {number[][]} The clipped ring; empty when nothing is inside.
 */
export function clipRingToRect(ring, rect) {
  const edges = [
    { axis: 0, value: rect.west, keep: (p) => p[0] >= rect.west },
    { axis: 0, value: rect.east, keep: (p) => p[0] <= rect.east },
    { axis: 1, value: rect.south, keep: (p) => p[1] >= rect.south },
    { axis: 1, value: rect.north, keep: (p) => p[1] <= rect.north },
  ];
  let points = ring;
  for (const edge of edges) {
    if (points.length === 0) return [];
    const next = [];
    for (let i = 0; i < points.length; i++) {
      const current = points[i];
      const previous = points[(i + points.length - 1) % points.length];
      const currentIn = edge.keep(current);
      const previousIn = edge.keep(previous);
      if (currentIn) {
        if (!previousIn)
          next.push(cross(previous, current, edge.axis, edge.value));
        next.push(current);
      } else if (previousIn) {
        next.push(cross(previous, current, edge.axis, edge.value));
      }
    }
    points = next;
  }
  return points;
}

/** Perpendicular distance from `p` to the segment a-b, in degrees (flat, small areas only). */
function distanceToSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx === 0 && dy === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy),
    ),
  );
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/**
 * Douglas-Peucker simplification. Keeps both ends. A tolerance of 0 or less
 * changes nothing.
 * @param {number[][]} line
 * @param {number} tolerance Degrees.
 */
export function simplifyLine(line, tolerance) {
  if (!(tolerance > 0) || line.length < 3) return line;
  const keep = new Array(line.length).fill(false);
  keep[0] = keep[line.length - 1] = true;
  const stack = [[0, line.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let worst = -1;
    let worstDistance = 0;
    for (let i = first + 1; i < last; i++) {
      const d = distanceToSegment(line[i], line[first], line[last]);
      if (d > worstDistance) {
        worstDistance = d;
        worst = i;
      }
    }
    if (worst !== -1 && worstDistance > tolerance) {
      keep[worst] = true;
      stack.push([first, worst], [worst, last]);
    }
  }
  return line.filter((_, i) => keep[i]);
}

/**
 * The runs of a line that stay near the rectangle: a segment is kept when at
 * least one end is inside. Cheap and enough for dashed borders; not an exact clip.
 * @returns {number[][][]} Zero or more polylines.
 */
export function splitLineByRect(line, rect) {
  const runs = [];
  let run = [];
  for (let i = 0; i < line.length; i++) {
    const here = inside(rect, line[i]);
    const next = i + 1 < line.length && inside(rect, line[i + 1]);
    if (here || next) run.push(line[i]);
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  return runs.filter((r) => r.length > 1);
}
