/**
 * @module layers/gnss/look
 * @description How a GNSS hex cell LOOKS on the map. This is the project's
 * hero layer, so it has its own colour and its own patterns:
 *
 *   high    solid deep violet            (observed, many degraded reports)
 *   medium  violet dots                  (observed, some degraded reports)
 *   normal  no fill, a slate outline     (observed, nothing alarming)
 *   sparse  hairline outline, no fill    (a few aircraft: too thin to call clear)
 *   no-data fainter hairline, no fill    (no aircraft seen: NOT the same as clear)
 *
 * Owner note 2026-11-25: the grey hatching hid the map underneath, so the thin
 * and empty cells are hairlines now (never filled). Coverage is still shown, in
 * the layer's legend counts and status line, so empty is never read as clear
 * (CLAUDE.md). Violet is used by nothing else on the map (zones are red and
 * orange), and dots versus solid carry medium versus high without colour.
 * Wording stays "interference indicators": ADS-B reports accuracy, not cause.
 *
 * Live, the server sends how long ago each hex was last flagged and last seen
 * (ticket 9), and the hex shows how recent the interference is instead:
 *
 *   recent           solid violet           (flagged in the last 3 hours, tunable)
 *   earlier-unseen   violet stripes         (flagged earlier, no aircraft since)
 *   earlier-cleared  faint violet outline   (flagged earlier, newer reports fine)
 *   normal           slate outline          (aircraft seen, nothing flagged)
 *   sparse, no-data  not drawn              (too few aircraft: NOT clear)
 *
 * Replay of a recorded day has no such ages and keeps the level looks above.
 *
 * Pure: it decides colours and draws small pattern tiles. The layer
 * (`index.js`) turns a kind into a shape's fill and outline.
 */
import { hexColor } from '../../render/color.js';

export const GNSS_VIOLET = Object.freeze({
  high: '#6d28d9',
  medium: '#8b5cf6',
  /** Neutral slate for the outline of a normal cell: not green, not "clear". */
  normal: '#94a3b8',
  sparse: '#8b949e',
  noData: '#6e7681',
  /** Outline of a hex flagged earlier whose newer reports looked fine. */
  faint: '#a78bfa',
});

/** Flagged this recently (or less) draws solid. Tunable per layer. */
export const GNSS_RECENT_MS = 3 * 60 * 60 * 1000;

export const GNSS_LOOK_KINDS = Object.freeze([
  'high',
  'medium',
  'normal',
  'sparse',
  'no-data',
  'recent',
  'earlier-unseen',
  'earlier-cleared',
]);

/** Fill opacity of the solid kinds and the flat-colour fallback. */
/* Low enough that place names and red/orange zones read through a heavy day
 * (docs/superpowers/specs/2026-12-14-gnss-three-days-design.md). */
const SOLID_ALPHA = Object.freeze({ high: 0.38, medium: 0.3 });

/** Small hexes (issue 41): the stronger the share, the more solid. */
export const SHARE_ALPHA = Object.freeze({
  'share-low': 0.16,
  'share-mid': 0.3,
  'share-high': 0.46,
});

/**
 * A small hex's live look. Never flagged (no hour with two degraded aircraft
 * at once): outline only. Flagged in the last few hours: solid, stronger with
 * the 24 h share. Flagged earlier only: stripes.
 */
export function shareKind(cell, flaggedAgoMs, recentMs = GNSS_RECENT_MS) {
  if (!Number.isFinite(flaggedAgoMs)) return 'share-normal';
  if (flaggedAgoMs > recentMs) return 'share-earlier';
  const percent = cell.percentDegraded;
  if (percent > 20) return 'share-high';
  return percent > 10 ? 'share-mid' : 'share-low';
}

/** A pattern tile is a power of two so it repeats without a seam. */
const TILE = 16;
/** How many times a tile repeats across a hex (about 12 px a tile at the home zoom). */
const REPEAT = 6;

/**
 * Which look a cell gets.
 * @param {{state?: 'observed'|'sparse'|'no-data'}|undefined} entry Coverage entry; undefined without coverage.
 * @param {{level: 'low'|'medium'|'high'}|null|undefined} cell The binned cell, if any aircraft were seen.
 * @returns {'high'|'medium'|'normal'|'sparse'|'no-data'}
 */
export function lookKind(entry, cell) {
  if (!cell || entry?.state === 'no-data') return 'no-data';
  // Thin and clean is weak evidence, not clear skies. A thin sample that is
  // clearly degraded keeps its level (one aircraft is already discounted).
  if (entry?.state === 'sparse' && cell.level === 'low') return 'sparse';
  if (cell.level === 'high') return 'high';
  if (cell.level === 'medium') return 'medium';
  return 'normal';
}

/**
 * Which look a cell gets live, from how long ago it was flagged and seen.
 * The look follows the flagged time, not the 24-hour level: one flagged hour
 * can be diluted to low over a day, and that hour still matters.
 * @param {{state?: 'observed'|'sparse'|'no-data'}|undefined} entry Coverage entry; undefined without coverage.
 * @param {object|null|undefined} cell The binned cell, if any aircraft were seen.
 * @param {{flaggedAgoMs: number|null, observedAgoMs: number}|undefined} age From the server.
 * @param {number} [recentMs]
 * @returns {'recent'|'earlier-unseen'|'earlier-cleared'|'normal'|'sparse'|'no-data'}
 */
export function recencyKind(entry, cell, age, recentMs = GNSS_RECENT_MS) {
  if (!cell || entry?.state === 'no-data') return 'no-data';
  const flagged = age?.flaggedAgoMs;
  if (!Number.isFinite(flagged))
    return entry?.state === 'sparse' ? 'sparse' : 'normal';
  if (flagged <= recentMs) return 'recent';
  // The server clamps both ages on its own, so "no report since" is >=, not ===.
  const observed = age.observedAgoMs;
  return Number.isFinite(observed) && observed < flagged
    ? 'earlier-cleared'
    : 'earlier-unseen';
}

const rgba = (hex, alpha) => {
  const [r, g, b] = hexColor(hex).map((v) => Math.round(v * 255));
  return `rgba(${r},${g},${b},${alpha})`;
};

/** The patterned kinds (medium: dots; earlier, no aircraft since: stripes). */
const PATTERNS = Object.freeze({
  medium: { name: 'dots', color: GNSS_VIOLET.medium, alpha: 0.7 },
  'earlier-unseen': { name: 'stripes', color: GNSS_VIOLET.medium, alpha: 0.7 },
});

function drawPattern(ctx, { name, color, alpha }) {
  ctx.clearRect(0, 0, TILE, TILE);
  if (name === 'stripes') {
    // Two 45-degree stripes a tile; the wrapped ends make it seamless.
    ctx.strokeStyle = rgba(color, alpha);
    ctx.lineWidth = 2.5;
    for (const offset of [-TILE, -TILE / 2, 0, TILE / 2, TILE]) {
      ctx.beginPath();
      ctx.moveTo(offset, TILE);
      ctx.lineTo(offset + TILE, 0);
      ctx.stroke();
    }
    return;
  }
  ctx.fillStyle = rgba(color, alpha);
  for (const [x, y] of [[8, 8]]) {
    ctx.beginPath();
    ctx.arc(x, y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function defaultCanvas(width, height) {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  if (typeof OffscreenCanvas !== 'undefined')
    return new OffscreenCanvas(width, height);
  return null;
}

/**
 * @param {{createCanvas?: (w: number, h: number) => object|null}} [options]
 *   `createCanvas` is for tests. With no canvas available the patterned
 *   kinds fall back to a flat colour, never a throw.
 */
export function createGnssLook({ createCanvas = defaultCanvas } = {}) {
  /** Each pattern is drawn once; the same canvas and key every time after. */
  const tiles = new Map();
  function tile(kind) {
    if (tiles.has(kind)) return tiles.get(kind);
    const spec = PATTERNS[kind];
    let image = null;
    try {
      const canvas = createCanvas(TILE, TILE);
      const ctx = canvas?.getContext?.('2d');
      if (ctx) {
        drawPattern(ctx, spec);
        image = { canvas, key: `gnss-${kind}-${spec.name}` };
      }
    } catch {
      image = null;
    }
    tiles.set(kind, image);
    return image;
  }

  const patterned = (kind) => {
    const image = tile(kind);
    return image
      ? { image, repeat: [REPEAT, REPEAT] }
      : hexColor(PATTERNS[kind].color, SOLID_ALPHA[kind] ?? 0.3);
  };

  return {
    /**
     * The shape fields for a kind: `fill`, `outline`, `outlineWidth`.
     * @param {'high'|'medium'|'normal'|'sparse'|'no-data'|'recent'|'earlier-unseen'|'earlier-cleared'} kind
     */
    style(kind) {
      switch (kind) {
        case 'share-earlier':
          return {
            fill: patterned('earlier-unseen'),
            outline: hexColor(GNSS_VIOLET.medium, 0.4),
            outlineWidth: 1,
          };
        case 'share-low':
        case 'share-mid':
        case 'share-high':
          return {
            fill: hexColor(GNSS_VIOLET.high, SHARE_ALPHA[kind]),
            outline: hexColor(GNSS_VIOLET.medium, 0.25),
            outlineWidth: 1,
          };
        case 'share-normal':
          // Seen, under 2%: a hairline at most, never a fill.
          return {
            fill: null,
            outline: hexColor(GNSS_VIOLET.normal, 0.22),
            outlineWidth: 1,
          };
        case 'earlier-unseen':
          return {
            fill: patterned('earlier-unseen'),
            outline: hexColor(GNSS_VIOLET.medium, 0.85),
            outlineWidth: 1.2,
          };
        case 'earlier-cleared':
          // No fill: newer reports looked fine. A violet outline, wider and
          // brighter than the slate "nothing flagged" outline.
          return {
            fill: null,
            outline: hexColor(GNSS_VIOLET.faint, 0.75),
            outlineWidth: 2,
          };
        case 'recent':
        case 'high':
          return {
            fill: hexColor(GNSS_VIOLET.high, SOLID_ALPHA.high),
            outline: hexColor(GNSS_VIOLET.high, 0.95),
            outlineWidth: 2,
          };
        case 'medium':
          return {
            fill: patterned('medium'),
            outline: hexColor(GNSS_VIOLET.medium, 0.8),
            outlineWidth: 1.2,
          };
        case 'sparse':
          // Thin evidence: a hairline, never a fill (it hid the map).
          return {
            fill: null,
            outline: hexColor(GNSS_VIOLET.sparse, 0.3),
            outlineWidth: 1,
          };
        case 'no-data':
          // No aircraft seen: a fainter hairline. Drawn, so empty is not blank.
          return {
            fill: null,
            outline: hexColor(GNSS_VIOLET.noData, 0.15),
            outlineWidth: 1,
          };
        case 'normal':
        default:
          // Aircraft seen, nothing flagged: a quiet slate outline (it shows
          // there is data), so a quiet day is not a bright honeycomb.
          return {
            fill: null,
            outline: hexColor(GNSS_VIOLET.normal, 0.45),
            outlineWidth: 1,
          };
      }
    },
  };
}
