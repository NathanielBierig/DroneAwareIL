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
 * Zoomed in (issue 49) the fills fade to a light tint, so towns and roads show
 * through, and the outline carries the level instead (`zoomFade`).
 *
 * Pure: it decides colours and draws small pattern tiles. The layer
 * (`index.js`) turns a kind into a shape's fill and outline.
 */
import { hexColor } from '../../render/color.js';
import { gnssShareLevel } from './records.js';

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

const SHARE_KIND_OF_LEVEL = Object.freeze({
  high: 'share-high',
  medium: 'share-mid',
  low: 'share-low',
});

/**
 * A small hex's live look. Never flagged (no hour with two degraded aircraft
 * at once): outline only. Flagged in the last few hours: solid, stronger with
 * the 24 h share level (`gnssShareLevel`, the same level the brief reports,
 * issue 56). Flagged earlier only: stripes.
 */
export function shareKind(cell, flaggedAgoMs, recentMs = GNSS_RECENT_MS) {
  if (!Number.isFinite(flaggedAgoMs)) return 'share-normal';
  if (flaggedAgoMs > recentMs) return 'share-earlier';
  return SHARE_KIND_OF_LEVEL[gnssShareLevel(cell.percentDegraded)];
}

/** Camera heights the fade runs between: none at FAR or above, full at NEAR. */
export const GNSS_FADE_FAR_M = 180_000;
export const GNSS_FADE_NEAR_M = 70_000;
/** Each change of step redraws the set, so there are only a few. */
const FADE_STEPS = 4;

/**
 * How far the hex fills have faded at a camera height, 0 (as from far) to 1.
 * Eased (smoothstep on the log of the height) and stepped. A small hex is
 * about 20 km across: at NEAR it fills a quarter of the screen.
 */
export function zoomFade(heightM) {
  if (!Number.isFinite(heightM)) return 0;
  const span = Math.log(GNSS_FADE_FAR_M / GNSS_FADE_NEAR_M);
  const x = Math.log(GNSS_FADE_FAR_M / Math.max(1, heightM)) / span;
  const t = Math.min(1, Math.max(0, x));
  return Math.round(t * t * (3 - 2 * t) * FADE_STEPS) / FADE_STEPS;
}

/** Camera height the stripes' on-screen size is set at (the far look). */
export const GNSS_STRIPE_REF_M = 180_000;
/** The most a pattern repeats per tile of the far look (about street level). */
const STRIPE_SCALE_MAX = 64;

/**
 * How many times more a hex's pattern repeats at a camera height, so stripes
 * and dots stay the same thin size on screen as you zoom in, as the borders
 * do (owner, 2026-12-22: "two thin stripes, not wide bars"). A power of two,
 * so a redraw happens only each time the zoom doubles.
 * @param {number} heightM
 * @returns {number} 1 at the far look or higher, up to 64.
 */
export function stripeScale(heightM) {
  if (!Number.isFinite(heightM) || heightM <= 0) return 1;
  const doublings = Math.round(Math.log2(GNSS_STRIPE_REF_M / heightM));
  return Math.min(STRIPE_SCALE_MAX, 2 ** Math.max(0, doublings));
}

/** Fill opacity once fully faded. */
const NEAR_ALPHA = Object.freeze({
  'share-low': 0.05,
  'share-mid': 0.08,
  'share-high': 0.11,
  recent: 0.1,
  high: 0.1,
});
/** The outline each kind ends with once fully faded: colour, alpha, width. */
const NEAR_OUTLINE = Object.freeze({
  'share-low': ['#c4b5fd', 0.85, 1.5],
  'share-mid': ['#a78bfa', 0.95, 2.5],
  'share-high': ['#7c3aed', 1, 3.5],
  'share-earlier': ['#c4b5fd', 0.45, 1],
  recent: ['#7c3aed', 1, 3],
  high: ['#7c3aed', 1, 3],
  medium: ['#a78bfa', 0.95, 2],
  'earlier-unseen': ['#c4b5fd', 0.45, 1],
});

const lerp = (from, to, t) => from + (to - from) * t;

/** A style's outline, `fade` of the way to the kind's zoomed-in outline. */
function fadedOutline(kind, style, fade) {
  const [color, alpha, width] = NEAR_OUTLINE[kind];
  const end = hexColor(color, alpha);
  return {
    outline: style.outline.map((v, i) => lerp(v, end[i], fade)),
    outlineWidth: lerp(style.outlineWidth, width, fade),
  };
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
  medium: { name: 'dots', color: GNSS_VIOLET.medium, alpha: 0.7, near: 0.3 },
  // Owner's pick (stripe designer, 2026-12-22): soft stripes over a light
  // tint, so the area reads without hiding the map.
  'earlier-unseen': {
    name: 'stripes',
    color: GNSS_VIOLET.medium,
    alpha: 0.25,
    near: 0.2,
    // Zoomed in you are inside one hex: the tint all but goes, the thin
    // stripes stay, so the street map reads (owner: "details matter more").
    tint: 0.12,
    nearTint: 0.02,
  },
});

function drawPattern(ctx, { name, color, alpha, tint = 0 }) {
  ctx.clearRect(0, 0, TILE, TILE);
  if (tint > 0) {
    ctx.fillStyle = rgba(color, tint);
    ctx.fillRect(0, 0, TILE, TILE);
  }
  if (name === 'stripes') {
    // Two thin 45-degree stripes a tile; the wrapped ends make it seamless.
    ctx.strokeStyle = rgba(color, alpha);
    ctx.lineWidth = 1.5;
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
  function tile(kind, fade) {
    const id = fade ? `${kind}-${fade}` : kind;
    if (tiles.has(id)) return tiles.get(id);
    const spec = PATTERNS[kind];
    let image = null;
    try {
      const canvas = createCanvas(TILE, TILE);
      const ctx = canvas?.getContext?.('2d');
      if (ctx) {
        drawPattern(ctx, {
          ...spec,
          alpha: lerp(spec.alpha, spec.near, fade),
          tint: lerp(spec.tint ?? 0, spec.nearTint ?? spec.tint ?? 0, fade),
        });
        image = { canvas, key: `gnss-${id}-${spec.name}` };
      }
    } catch {
      image = null;
    }
    tiles.set(id, image);
    return image;
  }

  const patterned = (kind, fade, scale) => {
    const image = tile(kind, fade);
    return image
      ? { image, repeat: [REPEAT * scale, REPEAT * scale] }
      : hexColor(
          PATTERNS[kind].color,
          lerp(SOLID_ALPHA[kind] ?? 0.3, 0.08, fade),
        );
  };

  /** A solid fill of a kind, lighter the further it has faded. */
  const solid = (kind, color, alpha, fade) =>
    hexColor(color, lerp(alpha, NEAR_ALPHA[kind], fade));

  function baseStyle(kind, fade, scale) {
    switch (kind) {
      case 'share-earlier':
        return {
          fill: patterned('earlier-unseen', fade, scale),
          outline: hexColor('#c4b5fd', 0.45),
          outlineWidth: 1,
        };
      case 'share-low':
      case 'share-mid':
      case 'share-high':
        return {
          fill: solid(kind, GNSS_VIOLET.high, SHARE_ALPHA[kind], fade),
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
          fill: patterned('earlier-unseen', fade, scale),
          outline: hexColor('#c4b5fd', 0.45),
          outlineWidth: 1,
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
          fill: solid(kind, GNSS_VIOLET.high, SOLID_ALPHA.high, fade),
          outline: hexColor(GNSS_VIOLET.high, 0.95),
          outlineWidth: 2,
        };
      case 'medium':
        return {
          fill: patterned('medium', fade, scale),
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
  }

  return {
    /**
     * The shape fields for a kind: `fill`, `outline`, `outlineWidth`.
     * @param {'high'|'medium'|'normal'|'sparse'|'no-data'|'recent'|'earlier-unseen'|'earlier-cleared'} kind
     * @param {number} [fade] From `zoomFade`; 0 is the far-away look.
     * @param {number} [scale] From `stripeScale`; 1 is the far-away look.
     */
    style(kind, fade = 0, scale = 1) {
      const style = baseStyle(kind, fade, scale);
      return fade && NEAR_OUTLINE[kind]
        ? { ...style, ...fadedOutline(kind, style, fade) }
        : style;
    },
  };
}
