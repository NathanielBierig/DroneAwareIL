import assert from 'node:assert/strict';
import test from 'node:test';
import { hexColor } from '../../render/color.js';
import {
  GNSS_LOOK_KINDS,
  GNSS_VIOLET,
  createGnssLook,
  lookKind,
} from './look.js';

/** A canvas whose 2D context records what was drawn. */
function fakeCanvasFactory() {
  const made = [];
  const createCanvas = (width, height) => {
    const log = [];
    const ctx = { log };
    for (const m of [
      'clearRect', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'arc', 'fill', 'fillRect',
    ])
      ctx[m] = (...a) => log.push({ m, a, strokeStyle: ctx.strokeStyle, fillStyle: ctx.fillStyle });
    const canvas = { width, height, getContext: () => ctx, ctx };
    made.push(canvas);
    return canvas;
  };
  return { createCanvas, made };
}

const hue = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};

test('the interference colours are violet, a hue nothing else on the map uses', () => {
  for (const key of ['high', 'medium']) {
    const h = hue(GNSS_VIOLET[key]);
    assert.ok(h >= 250 && h <= 285, `${key} hue ${h}`);
  }
});

test('no traffic-light colours: nothing reads green, amber or red like a zone', () => {
  const zoneRed = hue('#d62828');
  const zoneOrange = hue('#f08a00');
  for (const hex of Object.values(GNSS_VIOLET)) {
    if (hex === GNSS_VIOLET.noData || hex === GNSS_VIOLET.sparse || hex === GNSS_VIOLET.normal)
      continue; // neutral greys carry no hue
    const h = hue(hex);
    assert.ok(Math.abs(h - zoneRed) > 60 && Math.abs(h - zoneOrange) > 60, `${hex} hue ${h}`);
  }
});

test('lookKind: no cell or no aircraft is no-data; thin and clean is sparse', () => {
  assert.equal(lookKind({ state: 'no-data' }, null), 'no-data');
  assert.equal(lookKind({ state: 'observed' }, null), 'no-data');
  assert.equal(lookKind({ state: 'sparse' }, { level: 'low' }), 'sparse');
});

test('lookKind: a thin sample that is clearly degraded keeps its level', () => {
  assert.equal(lookKind({ state: 'sparse' }, { level: 'high' }), 'high');
  assert.equal(lookKind({ state: 'sparse' }, { level: 'medium' }), 'medium');
});

test('lookKind: an observed cell is high, medium or normal by its level', () => {
  assert.equal(lookKind({ state: 'observed' }, { level: 'high' }), 'high');
  assert.equal(lookKind({ state: 'observed' }, { level: 'medium' }), 'medium');
  assert.equal(lookKind({ state: 'observed' }, { level: 'low' }), 'normal');
});

test('lookKind: without coverage (upstream mode) a cell is judged by its level alone', () => {
  assert.equal(lookKind(undefined, { level: 'high' }), 'high');
  assert.equal(lookKind(undefined, { level: 'low' }), 'normal');
});

test('the five kinds are exactly the ones the legend explains', () => {
  assert.deepEqual([...GNSS_LOOK_KINDS], ['high', 'medium', 'normal', 'sparse', 'no-data']);
});

test('high is a solid violet fill and medium is dots; sparse and no-data are faint hairline outlines, no fill', () => {
  const { createCanvas } = fakeCanvasFactory();
  const look = createGnssLook({ createCanvas });
  const high = look.style('high');
  assert.deepEqual(high.fill, hexColor(GNSS_VIOLET.high, 0.55));
  assert.ok(high.outline, 'high has an outline');
  const dots = look.style('medium');
  assert.ok(dots.fill?.image?.canvas, 'medium fills with an image');
  assert.match(dots.fill.image.key, /dots/);
  assert.ok(Array.isArray(dots.fill.repeat) && dots.fill.repeat[0] > 1, 'medium repeats');
  // Owner note 2026-11-25: the grey hexes hid the map. Thin and empty cells
  // are now hairlines: no fill, no hatching, a faint outline.
  for (const kind of ['sparse', 'no-data']) {
    const style = look.style(kind);
    assert.equal(style.fill, null, `${kind} has no fill`);
    assert.ok(style.outline, `${kind} keeps an outline, so empty is still drawn`);
    assert.ok(style.outline[3] <= 0.4, `${kind} outline is faint`);
    assert.ok(style.outlineWidth <= 1, `${kind} outline is a hairline`);
  }
  assert.ok(
    look.style('sparse').outline[3] > look.style('no-data').outline[3],
    'thin evidence is slightly stronger than no aircraft at all',
  );
});

test('an observed, normal cell has no fill, only a faint outline (not "clear", just not alarming)', () => {
  const look = createGnssLook({ createCanvas: fakeCanvasFactory().createCanvas });
  const normal = look.style('normal');
  assert.equal(normal.fill, null);
  assert.ok(normal.outline);
});

test('the one pattern (dots) is drawn once and reused: the same key and canvas every time', () => {
  const { createCanvas, made } = fakeCanvasFactory();
  const look = createGnssLook({ createCanvas });
  const a = look.style('medium').fill.image;
  const b = look.style('medium').fill.image;
  assert.equal(a.key, b.key);
  assert.equal(a.canvas, b.canvas);
  look.style('sparse');
  look.style('no-data');
  look.style('high');
  assert.equal(made.length, 1, 'only the dots pattern is a canvas');
});

test('the dots pattern is really drawn: circles filled', () => {
  const { createCanvas } = fakeCanvasFactory();
  const look = createGnssLook({ createCanvas });
  const calls = look.style('medium').fill.image.canvas.ctx.log.map((c) => c.m);
  assert.ok(calls.includes('arc') && calls.includes('fill'));
});

test('a pattern tile is a power-of-two size so it repeats without a seam', () => {
  const { createCanvas } = fakeCanvasFactory();
  const look = createGnssLook({ createCanvas });
  const { canvas } = look.style('medium').fill.image;
  assert.equal(canvas.width, canvas.height);
  assert.ok((canvas.width & (canvas.width - 1)) === 0, `size ${canvas.width}`);
});

test('with no canvas available it falls back to flat colour, never throws', () => {
  const look = createGnssLook({ createCanvas: () => null });
  const dots = look.style('medium');
  assert.ok(dots.fill && !dots.fill.image, 'medium is a flat colour');
  for (const kind of ['sparse', 'no-data', 'normal']) assert.equal(look.style(kind).fill, null, kind);
});
