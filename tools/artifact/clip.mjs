// Clip polygon outlines to a lon/lat box (Sutherland-Hodgman). Used to cut the
// Natural Earth land and lake outlines (public domain) down to this region so
// the standalone preview page can draw a coastline without a tile server.

const INSIDE = {
  west: (p, b) => p[0] >= b.west,
  east: (p, b) => p[0] <= b.east,
  south: (p, b) => p[1] >= b.south,
  north: (p, b) => p[1] <= b.north,
};

function cross(a, b, edge, box) {
  const [x1, y1] = a;
  const [x2, y2] = b;
  if (edge === 'west' || edge === 'east') {
    const x = box[edge];
    return [x, y1 + ((y2 - y1) * (x - x1)) / (x2 - x1)];
  }
  const y = box[edge];
  return [x1 + ((x2 - x1) * (y - y1)) / (y2 - y1), y];
}

/** Clip one closed ring ([lon, lat] points, first equals last) to the box. */
export function clipRingToBox(ring, box) {
  let points = ring.slice(0, -1);
  for (const edge of ['west', 'east', 'south', 'north']) {
    if (!points.length) return [];
    const next = [];
    for (let i = 0; i < points.length; i += 1) {
      const cur = points[i];
      const prev = points[(i + points.length - 1) % points.length];
      const curIn = INSIDE[edge](cur, box);
      const prevIn = INSIDE[edge](prev, box);
      if (curIn) {
        if (!prevIn) next.push(cross(prev, cur, edge, box));
        next.push(cur);
      } else if (prevIn) next.push(cross(prev, cur, edge, box));
    }
    points = next;
  }
  if (!points.length) return [];
  return [...points, [...points[0]]];
}

const round3 = (v) => Math.round(v * 1000) / 1000;

/**
 * Outer rings of every polygon in a FeatureCollection, clipped to the box and
 * rounded to 3 decimals (about 100 m). Holes are ignored. Rings with fewer than
 * 4 distinct points after rounding are dropped.
 */
export function clipGeoJsonToBox(geojson, box) {
  const out = [];
  for (const feature of geojson.features ?? []) {
    const g = feature.geometry;
    if (!g) continue;
    const polygons = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const rings of polygons) {
      const clipped = clipRingToBox(rings[0], box).map(([x, y]) => [round3(x), round3(y)]);
      const deduped = clipped.filter((p, i) => i === 0 || p[0] !== clipped[i - 1][0] || p[1] !== clipped[i - 1][1]);
      const distinct = new Set(deduped.map((p) => `${p[0]},${p[1]}`));
      if (distinct.size >= 3) out.push(deduped);
    }
  }
  return out;
}
