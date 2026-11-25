/**
 * @module maps/outlineBasemap/draw
 * @description Paints one web-mercator map tile of the outline base map: grey
 * outside the data, white sea, pale land, thin highways, dashed borders, a solid coastline,
 * and a few city and country names. Pure drawing against the small canvas
 * API below (`ctx`), so it is tested with a recording fake and used by the
 * Cesium imagery provider with a real canvas.
 *
 * Data: `src/data/basemap/outlineBasemap.json` (Natural Earth, public domain).
 * Labels are drawn by every tile they reach, each clipped by its own canvas,
 * so a name that crosses a tile edge joins up.
 */
import { tilePixel } from './geometry.js';

export const OUTLINE_STYLE = Object.freeze({
  /** Beyond the data: honest "no map here", not sea. */
  outside: '#e6e8eb',
  sea: '#ffffff',
  land: '#eceae4',
  /** Highways: thin and pale, so zones and GNSS cells stay readable over them. */
  road: '#d3cdbd',
  border: '#b9b5aa',
  coast: '#8d93a0',
  city: '#1c2128',
  halo: '#ffffff',
  country: '#9aa3ab',
});

/** Country names are for orientation: gone once you are zoomed in. */
const COUNTRY_MAX_LEVEL = 8;
/** A label is skipped when its dot is farther than this many pixels outside the tile. */
const LABEL_REACH = 130;

/**
 * @param {object} ctx A 2D canvas context (or a recording fake).
 * @param {{x: number, y: number, level: number, size?: number}} tile
 * @param {object} data The outline base map data.
 * @param {typeof OUTLINE_STYLE} [style]
 */
export function drawOutlineTile(ctx, tile, data, style = OUTLINE_STYLE) {
  const { x: tx, y: ty, level } = tile;
  const size = tile.size ?? 512;
  const project = ([lon, lat]) => tilePixel(lon, lat, tx, ty, level, size);

  ctx.fillStyle = style.outside;
  ctx.fillRect(0, 0, size, size);

  const e = data.meta.extent;
  const topLeft = project([e.west, e.north]);
  const bottomRight = project([e.east, e.south]);
  const touchesData =
    bottomRight.x > 0 && topLeft.x < size && bottomRight.y > 0 && topLeft.y < size;

  if (touchesData) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(topLeft.x, topLeft.y, bottomRight.x - topLeft.x, bottomRight.y - topLeft.y);
    ctx.clip();

    ctx.fillStyle = style.sea;
    ctx.fillRect(0, 0, size, size);

    ctx.beginPath();
    for (const ring of data.land) tracePath(ctx, ring, project, true);
    ctx.fillStyle = style.land;
    ctx.fill('evenodd');

    // Older data files have no highways list.
    if (data.highways?.length) {
      ctx.setLineDash([]);
      ctx.lineWidth = 0.8;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = style.road;
      ctx.beginPath();
      for (const line of data.highways) tracePath(ctx, line, project, false);
      ctx.stroke();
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

  drawLabels(ctx, data.places, project, level, size, style);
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

function drawLabels(ctx, places, project, level, size, style) {
  const reach = LABEL_REACH;
  for (const place of places) {
    if (level < place.minZoom) continue;
    if (place.kind === 'country' && level > COUNTRY_MAX_LEVEL) continue;
    const p = project([place.lon, place.lat]);
    if (p.x < -reach || p.x > size + reach || p.y < -reach || p.y > size + reach)
      continue;
    if (place.kind === 'city') {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = style.city;
      ctx.fill();
      ctx.font = `600 ${12}px system-ui, "Segoe UI", sans-serif`;
      ctx.textAlign = 'left';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = style.halo;
      ctx.strokeText(place.name, p.x + 7, p.y + 4);
      ctx.fillStyle = style.city;
      ctx.fillText(place.name, p.x + 7, p.y + 4);
    } else {
      ctx.font = `400 ${12}px system-ui, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${3}px`;
      ctx.fillStyle = style.country;
      ctx.fillText(place.name, p.x, p.y);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    }
  }
}
