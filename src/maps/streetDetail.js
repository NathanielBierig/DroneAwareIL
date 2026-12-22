/**
 * @module maps/streetDetail
 * @description Street detail for the outline map (owner, 2026-12-22): once
 * zoomed in to about a city, each outline tile is drawn from OpenStreetMap's
 * own tiles instead (streets, parks, paths, names), darkened to the site's
 * night look, so a park is readable. Zoomed out the plain outline map stays.
 *
 * The outline map's tiles are 512 px Web Mercator tiles; one at level L is
 * the 2x2 OpenStreetMap 256 px tiles at level L + 1, drawn at their own size.
 * The owner picked the switch on a flat comparison map at its zoom 11 (256 px
 * tiles): the same ground detail as a 512 px tile at level 10.
 *
 * The night look is the owner's pick "F" (prototype 2026-12-22): CSS
 * `brightness(0.42) saturate(0.7) contrast(1.25) sepia(0.15) hue-rotate(180deg)`.
 * It is applied to the pixels here, as one colour matrix, so every browser
 * draws it the same (Safari's canvas has no `filter`).
 */

/** The first outline level drawn from OpenStreetMap tiles. */
export const STREET_MIN_LEVEL = 10;
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
/** OpenStreetMap's deepest tile level. */
const OSM_MAX_LEVEL = 19;

/**
 * The OpenStreetMap tiles one outline tile is drawn from, with where each
 * goes on the outline tile, or none below the switch level.
 * @param {{x: number, y: number, level: number}} tile
 * @param {number} [size] The outline tile's width in pixels.
 * @returns {{url: string, dx: number, dy: number, size: number}[]}
 */
export function streetTilesFor({ x, y, level }, size = 512) {
  if (!(level >= STREET_MIN_LEVEL)) return [];
  const z = Math.min(level + 1, OSM_MAX_LEVEL);
  const split = 2 ** (z - level); // 2, or 1 past OSM's deepest level
  const part = size / split;
  const tiles = [];
  for (let j = 0; j < split; j += 1)
    for (let i = 0; i < split; i += 1)
      tiles.push({
        url: OSM_TILE_URL.replace('{z}', String(z))
          .replace('{x}', String(x * split + i))
          .replace('{y}', String(y * split + j)),
        dx: i * part,
        dy: j * part,
        size: part,
      });
  return tiles;
}

/* CSS filter effect matrices (Filter Effects Module, level 1), each 3x4:
 * rows are r, g, b; the 4th column is an offset in 0..1. */
const linear = (m) => [
  [m[0], m[1], m[2], 0],
  [m[3], m[4], m[5], 0],
  [m[6], m[7], m[8], 0],
];
const brightness = (b) => linear([b, 0, 0, 0, b, 0, 0, 0, b]);
const saturate = (s) =>
  linear([
    0.213 + 0.787 * s,
    0.715 - 0.715 * s,
    0.072 - 0.072 * s,
    0.213 - 0.213 * s,
    0.715 + 0.285 * s,
    0.072 - 0.072 * s,
    0.213 - 0.213 * s,
    0.715 - 0.715 * s,
    0.072 + 0.928 * s,
  ]);
const contrast = (c) => [
  [c, 0, 0, 0.5 - 0.5 * c],
  [0, c, 0, 0.5 - 0.5 * c],
  [0, 0, c, 0.5 - 0.5 * c],
];
const sepia = (a) => {
  const k = 1 - a;
  return linear([
    0.393 + 0.607 * k,
    0.769 - 0.769 * k,
    0.189 - 0.189 * k,
    0.349 - 0.349 * k,
    0.686 + 0.314 * k,
    0.168 - 0.168 * k,
    0.272 - 0.272 * k,
    0.534 - 0.534 * k,
    0.131 + 0.869 * k,
  ]);
};
const hueRotate = (deg) => {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return linear([
    0.213 + c * 0.787 - s * 0.213,
    0.715 - c * 0.715 - s * 0.715,
    0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143,
    0.715 + c * 0.285 + s * 0.14,
    0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787,
    0.715 - c * 0.715 + s * 0.715,
    0.072 + c * 0.928 + s * 0.072,
  ]);
};

/** `b` after `a`, both 3x4 affine colour matrices. */
function compose(b, a) {
  return b.map((row) => [
    row[0] * a[0][0] + row[1] * a[1][0] + row[2] * a[2][0],
    row[0] * a[0][1] + row[1] * a[1][1] + row[2] * a[2][1],
    row[0] * a[0][2] + row[1] * a[1][2] + row[2] * a[2][2],
    row[0] * a[0][3] + row[1] * a[1][3] + row[2] * a[2][3] + row[3],
  ]);
}

/** The night look as one matrix, the CSS functions in their order. */
export const NIGHT_MATRIX = Object.freeze(
  [brightness(0.42), saturate(0.7), contrast(1.25), sepia(0.15), hueRotate(180)]
    .reduce((acc, m) => compose(m, acc))
    .map((row) => Object.freeze(row)),
);

/**
 * Darkens RGBA pixels in place to the night look (alpha kept).
 * @param {Uint8ClampedArray} data
 * @param {readonly (readonly number[])[]} [m]
 */
export function applyNightLook(data, m = NIGHT_MATRIX) {
  const [r0, r1, r2, r3] = m[0];
  const [g0, g1, g2, g3] = m[1];
  const [b0, b1, b2, b3] = m[2];
  const o0 = r3 * 255;
  const o1 = g3 * 255;
  const o2 = b3 * 255;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    // A Uint8ClampedArray rounds and clamps each value on its own.
    data[i] = r0 * r + r1 * g + r2 * b + o0;
    data[i + 1] = g0 * r + g1 * g + g2 * b + o1;
    data[i + 2] = b0 * r + b1 * g + b2 * b + o2;
  }
}

/** A tile image, fetched with CORS so its pixels can be read back. */
async function loadTileImage(url) {
  const response = await fetch(url, { mode: 'cors' });
  if (!response.ok) throw new Error(`Street tile HTTP ${response.status}`);
  return createImageBitmap(await response.blob());
}

/**
 * Draws one outline tile from OpenStreetMap tiles in the night look.
 * Resolves true once drawn; false below the switch level or when a tile
 * fails, leaving the canvas for the caller to draw the plain outline on.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x: number, y: number, level: number}} tile
 * @param {{size?: number, loadImage?: (url: string) => Promise<any>}} [options]
 *   `loadImage` is for tests.
 * @returns {Promise<boolean>}
 */
export async function drawStreetTile(
  ctx,
  tile,
  { size = 512, loadImage = loadTileImage } = {},
) {
  const parts = streetTilesFor(tile, size);
  if (!parts.length) return false;
  let images;
  try {
    images = await Promise.all(parts.map((part) => loadImage(part.url)));
  } catch {
    return false;
  }
  try {
    parts.forEach((part, n) =>
      ctx.drawImage(images[n], part.dx, part.dy, part.size, part.size),
    );
    const pixels = ctx.getImageData(0, 0, size, size);
    applyNightLook(pixels.data);
    ctx.putImageData(pixels, 0, 0);
    return true;
  } catch {
    // A canvas the browser will not read back (no CORS): start clean.
    ctx.clearRect(0, 0, size, size);
    return false;
  } finally {
    for (const image of images) image?.close?.();
  }
}
