// How much two zone polygons overlap, as intersection over union, by sampling a
// grid over their joint bounding box. Good to a few percent, which is plenty for
// "is this the same area in two sources". Pure; used by the zone build.

const box = (rings) => {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const ring of rings)
    for (const [x, y] of ring) {
      west = Math.min(west, x);
      east = Math.max(east, x);
      south = Math.min(south, y);
      north = Math.max(north, y);
    }
  return { west, south, east, north };
};

function inside(x, y, rings) {
  let isIn = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) isIn = !isIn;
    }
  return isIn;
}

/** The outer ring of each polygon of a Polygon or MultiPolygon geometry. */
export function outerRings(geometry) {
  if (geometry?.type === 'Polygon') return [geometry.coordinates[0]];
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates.map((polygon) => polygon[0]);
  return [];
}

/**
 * Intersection over union of two shapes, each a list of outer rings
 * `[lon, lat][]`. 0 for shapes whose boxes do not touch.
 */
export function overlapRatio(ringsA, ringsB, samples = 160) {
  if (!ringsA.length || !ringsB.length) return 0;
  const a = box(ringsA);
  const b = box(ringsB);
  if (a.east < b.west || b.east < a.west || a.north < b.south || b.north < a.south) return 0;
  const west = Math.min(a.west, b.west);
  const east = Math.max(a.east, b.east);
  const south = Math.min(a.south, b.south);
  const north = Math.max(a.north, b.north);
  let both = 0;
  let either = 0;
  for (let i = 0; i < samples; i++)
    for (let j = 0; j < samples; j++) {
      const x = west + ((i + 0.5) * (east - west)) / samples;
      const y = south + ((j + 0.5) * (north - south)) / samples;
      const inA = inside(x, y, ringsA);
      const inB = inside(x, y, ringsB);
      if (inA && inB) both++;
      if (inA || inB) either++;
    }
  return either ? both / either : 0;
}
