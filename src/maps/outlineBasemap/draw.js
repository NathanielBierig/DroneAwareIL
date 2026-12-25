/**
 * @module maps/outlineBasemap/draw
 * @description Paints one web-mercator map tile of the outline base map: black
 * outside the data, near-black sea and land, thin highways, dashed borders, a solid coastline,
 * and a few city and country names. Pure drawing against the small canvas
 * API below (`ctx`), so it is tested with a recording fake and used by the
 * Cesium imagery provider with a real canvas.
 *
 * Data: `src/data/basemap/outlineBasemap.json` (Natural Earth, public domain).
 * Labels are drawn by every tile they reach, each clipped by its own canvas,
 * so a name that crosses a tile edge joins up.
 */
import { tilePixel, worldPixel } from './geometry.js';

export const OUTLINE_STYLE = Object.freeze({
  /** Beyond the data: honest "no map here", not sea. */
  // Dark palette (owner, 2026-12-10): black-and-blue theme, near-black land
  // and sea with light labels, so the red and orange zones carry the colour.
  outside: '#000000',
  sea: '#070a10',
  land: '#141518',
  /** Highways: thin and dim, so zones and GNSS cells stay readable over them. */
  road: '#2e3036',
  border: '#4a4d55',
  coast: '#3d4452',
  city: '#ececee',
  halo: '#000000',
  country: '#6b7079',
  /** OpenStreetMap roads: a little brighter than the Natural Earth highways, so they read, still under zones and GNSS cells. */
  osmMain: '#454951',
  osmPrimary: '#33363d',
  /** Secondary roads (zoomed in only): dimmer still, a hint of the street grid. */
  osmSecondary: '#26282d',
  town: '#c9ccd2',
  village: '#8f939b',
});

/** Country names are for orientation: gone once you are zoomed in. */
const COUNTRY_MAX_LEVEL = 8;
/** With OpenStreetMap detail loaded, the coarse Natural Earth highways stop here (they would show as ghost lines beside the OSM ones). */
const NE_HIGHWAY_MAX_LEVEL = 8;
/** OpenStreetMap motorways and trunks from this level, primary roads from the next tier. */
const OSM_MAIN_MIN_LEVEL = 6;
const OSM_PRIMARY_MIN_LEVEL = 9;
/** Secondary roads only once zoomed in to town scale (owner, 2026-12-11). */
const OSM_SECONDARY_MIN_LEVEL = 11;
/**
 * Where a country name may go, in pixels down from its own point, best first:
 * it steps off a city label in its way (Beirut under LEBANON). With no free
 * step it is not drawn: the city is the more useful name.
 */
const COUNTRY_STEPS = Object.freeze([0, 18, -18, 32, -32]);
/** A label is skipped when its dot is farther than this many pixels outside the tile. */
const LABEL_REACH = 130;

/**
 * @param {object} ctx A 2D canvas context (or a recording fake).
 * @param {{x: number, y: number, level: number, size?: number}} tile
 * @param {object} data The outline base map data.
 * @param {typeof OUTLINE_STYLE} [style]
 * @param {{hebrew?: boolean}} [options] Hebrew place names where known.
 */
export function drawOutlineTile(
  ctx,
  tile,
  data,
  style = OUTLINE_STYLE,
  { hebrew = false } = {},
) {
  const { x: tx, y: ty, level } = tile;
  const size = tile.size ?? 512;
  const project = ([lon, lat]) => tilePixel(lon, lat, tx, ty, level, size);

  ctx.fillStyle = style.outside;
  ctx.fillRect(0, 0, size, size);

  const e = data.meta.extent;
  const topLeft = project([e.west, e.north]);
  const bottomRight = project([e.east, e.south]);
  const touchesData =
    bottomRight.x > 0 &&
    topLeft.x < size &&
    bottomRight.y > 0 &&
    topLeft.y < size;

  if (touchesData) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(
      topLeft.x,
      topLeft.y,
      bottomRight.x - topLeft.x,
      bottomRight.y - topLeft.y,
    );
    ctx.clip();

    ctx.fillStyle = style.sea;
    ctx.fillRect(0, 0, size, size);

    ctx.beginPath();
    for (const ring of data.land) tracePath(ctx, ring, project, true);
    ctx.fillStyle = style.land;
    ctx.fill('evenodd');

    // Older data files have no highways list.
    if (data.highways?.length && (!data.osm || level <= NE_HIGHWAY_MAX_LEVEL)) {
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = style.road;
      ctx.beginPath();
      for (const line of data.highways) tracePath(ctx, line, project, false);
      ctx.stroke();
    }

    if (data.osm) {
      if (level >= OSM_SECONDARY_MIN_LEVEL && data.osm.roads.secondary)
        strokeLines(
          ctx,
          data.osm.roads.secondary,
          project,
          size,
          style.osmSecondary,
          0.8,
        );
      if (level >= OSM_PRIMARY_MIN_LEVEL)
        strokeLines(
          ctx,
          data.osm.roads.primary,
          project,
          size,
          style.osmPrimary,
          1,
        );
      if (level >= OSM_MAIN_MIN_LEVEL)
        strokeLines(
          ctx,
          data.osm.roads.main,
          project,
          size,
          style.osmMain,
          1.5,
        );
    }

    ctx.setLineDash([3, 2]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = style.border;
    ctx.beginPath();
    for (const line of data.borders) tracePath(ctx, line, project, false);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = style.coast;
    ctx.beginPath();
    for (const ring of data.land) tracePath(ctx, ring, project, true);
    ctx.stroke();
    ctx.restore();
  }

  drawLabels(
    ctx,
    data.osm ? [...data.places, ...data.osm.places] : data.places,
    project,
    level,
    size,
    style,
    hebrew,
  );
}

/** Each list of lines' bounding boxes, worked out once: `[west, south, east, north]` per line, flat. */
const boxCache = new WeakMap();
function boxesOf(lines) {
  let boxes = boxCache.get(lines);
  if (!boxes) {
    boxes = new Float64Array(lines.length * 4);
    lines.forEach((line, i) => {
      let w = 999,
        s = 99,
        e = -999,
        n = -99;
      for (const [lon, lat] of line) {
        if (lon < w) w = lon;
        if (lon > e) e = lon;
        if (lat < s) s = lat;
        if (lat > n) n = lat;
      }
      boxes.set([w, s, e, n], i * 4);
    });
    boxCache.set(lines, boxes);
  }
  return boxes;
}

/**
 * Stroke only the lines whose box reaches this tile. There are thousands of
 * OpenStreetMap lines and every tile asks for them, so the rest are skipped
 * before they are projected.
 */
function strokeLines(ctx, lines, project, size, colour, width) {
  if (!lines.length) return;
  const boxes = boxesOf(lines);
  const pad = 4;
  ctx.setLineDash([]);
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = colour;
  ctx.beginPath();
  for (let i = 0; i < lines.length; i++) {
    const a = project([boxes[i * 4], boxes[i * 4 + 3]]); // west, north: top-left
    const b = project([boxes[i * 4 + 2], boxes[i * 4 + 1]]); // east, south: bottom-right
    if (b.x < -pad || a.x > size + pad || b.y < -pad || a.y > size + pad)
      continue;
    tracePath(ctx, lines[i], project, false);
  }
  ctx.stroke();
}

/** Add one ring or line to the current path. */
function tracePath(ctx, points, project, close) {
  for (let i = 0; i < points.length; i++) {
    const p = project(points[i]);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  if (close) ctx.closePath();
}

const nameOf = (place, hebrew) => (hebrew && place.nameHe) || place.name;

/**
 * How far down to draw a country's name so it touches no city label shown at
 * this level, or null when every step is taken. Worked out in world pixels
 * from estimated text widths, so every tile the name crosses agrees.
 * @param {{name: string, nameHe?: string, lat: number, lon: number}} country
 * @param {object[]} places All labels; only the cities shown count.
 * @returns {number|null}
 */
export function countryLabelStep(country, places, level, size, hebrew = false) {
  const at = worldPixel(country.lon, country.lat, level, size);
  // 12px capitals with 3px between the letters, centred on the point.
  const half = (nameOf(country, hebrew).length * 11.5) / 2;
  const taken = [];
  for (const place of places) {
    if (place.kind === 'country' || level < place.minZoom) continue;
    const p = worldPixel(place.lon, place.lat, level, size);
    // The dot, then 12px text from 7px to its right.
    const left = p.x - at.x - 4;
    const right = p.x - at.x + 7 + nameOf(place, hebrew).length * 7;
    if (left < half + 4 && right > -half - 4)
      taken.push([p.y - at.y - 9, p.y - at.y + 8]);
  }
  // The name's own ink (9px above its baseline, 3px below) and 4px of air.
  const free = (dy) =>
    taken.every(([top, bottom]) => dy + 7 <= top || dy - 13 >= bottom);
  return COUNTRY_STEPS.find(free) ?? null;
}

function drawLabels(ctx, places, project, level, size, style, hebrew) {
  const reach = LABEL_REACH;
  for (const place of places) {
    const label = nameOf(place, hebrew);
    if (level < place.minZoom) continue;
    if (place.kind === 'country' && level > COUNTRY_MAX_LEVEL) continue;
    const p = project([place.lon, place.lat]);
    if (
      p.x < -reach ||
      p.x > size + reach ||
      p.y < -reach ||
      p.y > size + reach
    )
      continue;
    if (
      place.kind === 'city' ||
      place.kind === 'town' ||
      place.kind === 'village'
    ) {
      // Cities are the boldest; towns and villages (OpenStreetMap) a size down,
      // but the label box stays what select.js assumed when it spaced them.
      const colour =
        place.kind === 'village'
          ? style.village
          : place.kind === 'town'
            ? style.town
            : style.city;
      ctx.beginPath();
      ctx.arc(p.x, p.y, place.kind === 'village' ? 2 : 3, 0, Math.PI * 2);
      ctx.fillStyle = colour;
      ctx.fill();
      ctx.font = `${place.kind === 'city' ? 600 : 500} ${12}px system-ui, "Segoe UI", sans-serif`;
      ctx.textAlign = 'left';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = style.halo;
      ctx.strokeText(label, p.x + 7, p.y + 4);
      ctx.fillStyle = colour;
      ctx.fillText(label, p.x + 7, p.y + 4);
    } else {
      const step = countryLabelStep(place, places, level, size, hebrew);
      if (step === null) continue;
      ctx.font = `400 ${12}px system-ui, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${3}px`;
      ctx.fillStyle = style.country;
      ctx.fillText(label, p.x, p.y + step);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    }
  }
}
