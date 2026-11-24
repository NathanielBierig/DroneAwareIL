/**
 * @module layers/gnss/look
 * @description How a GNSS hex cell LOOKS on the map. This is the project's
 * hero layer, so it has its own colour and its own patterns:
 *
 *   high    solid deep violet            (observed, many degraded reports)
 *   medium  violet dots                  (observed, some degraded reports)
 *   normal  no fill, a faint outline     (observed, nothing alarming)
 *   sparse  grey diagonal hatching       (a few aircraft: too thin to call clear)
 *   no-data faint grey cross-hatching    (no aircraft seen: NOT the same as clear)
 *
 * Violet is used by nothing else on the map (zones are red and orange), and
 * the patterns carry the meaning without colour, so the map reads for
 * colour-blind viewers too. Empty data is never drawn as clear (CLAUDE.md).
 * Wording stays "interference indicators": ADS-B reports accuracy, not cause.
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
});

export const GNSS_LOOK_KINDS = Object.freeze([
  'high',
  'medium',
  'normal',
  'sparse',
  'no-data',
]);

/** Fill opacity of the solid kinds and the flat-colour fallbacks. */
const SOLID_ALPHA = Object.freeze({ high: 0.55, medium: 0.42, sparse: 0.28, 'no-data': 0.12 });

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

const rgba = (hex, alpha) => {
  const [r, g, b] = hexColor(hex).map((v) => Math.round(v * 255));
  return `rgba(${r},${g},${b},${alpha})`;
};

/** The pattern each patterned kind draws, and its colour. */
const PATTERNS = Object.freeze({
  medium: { name: 'dots', color: GNSS_VIOLET.medium, alpha: 0.95 },
  sparse: { name: 'hatch', color: GNSS_VIOLET.sparse, alpha: 0.9 },
  'no-data': { name: 'cross', color: GNSS_VIOLET.noData, alpha: 0.55 },
});

function drawPattern(ctx, { name, color, alpha }) {
  ctx.clearRect(0, 0, TILE, TILE);
  if (name === 'dots') {
    ctx.fillStyle = rgba(color, alpha);
    for (const [x, y] of [[4, 4], [12, 12]]) {
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  ctx.strokeStyle = rgba(color, alpha);
  ctx.lineWidth = name === 'cross' ? 1 : 1.4;
  ctx.beginPath();
  // Diagonals running up to the right, x + y = 8, 16, 24: these tile seamlessly.
  for (const c of [8, 16, 24]) {
    ctx.moveTo(c, 0);
    ctx.lineTo(0, c);
  }
  if (name === 'cross') {
    // And the other way, x - y = -8, 0, 8.
    for (const y0 of [-8, 0, 8]) {
      ctx.moveTo(0, y0);
      ctx.lineTo(TILE, y0 + TILE);
    }
  }
  ctx.stroke();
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
      : hexColor(PATTERNS[kind].color, SOLID_ALPHA[kind]);
  };

  return {
    /**
     * The shape fields for a kind: `fill`, `outline`, `outlineWidth`.
     * @param {'high'|'medium'|'normal'|'sparse'|'no-data'} kind
     */
    style(kind) {
      switch (kind) {
        case 'high':
          return {
            fill: hexColor(GNSS_VIOLET.high, SOLID_ALPHA.high),
            outline: hexColor(GNSS_VIOLET.high, 0.9),
            outlineWidth: 1.5,
          };
        case 'medium':
          return {
            fill: patterned('medium'),
            outline: hexColor(GNSS_VIOLET.medium, 0.8),
            outlineWidth: 1.2,
          };
        case 'sparse':
          return {
            fill: patterned('sparse'),
            outline: hexColor(GNSS_VIOLET.sparse, 0.5),
            outlineWidth: 1,
          };
        case 'no-data':
          return {
            fill: patterned('no-data'),
            outline: hexColor(GNSS_VIOLET.noData, 0.18),
            outlineWidth: 1,
          };
        case 'normal':
        default:
          return {
            fill: null,
            outline: hexColor(GNSS_VIOLET.normal, 0.5),
            outlineWidth: 1,
          };
      }
    },
  };
}
