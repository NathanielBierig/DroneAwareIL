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

test('high is a solid violet fill, medium is dots, sparse is hatching, no-data is cross-hatching', () => {
  const { createCanvas } = fakeCanvasFactory();
  const look = createGnssLook({ createCanvas });
  const high = look.style('high');
  assert.deepEqual(high.fill, hexColor(GNSS_VIOLET.high, 0.55));
  assert.ok(high.outline, 'high has an outline');
  for (const [kind, pattern] of [['medium', 'dots'], ['sparse', 'hatch'], ['no-data', 'cross']]) {
    const style = look.style(kind);
    assert.ok(style.fill?.image?.canvas, `${kind} fills with an image`);
    assert.match(style.fill.image.key, new RegExp(pattern), kind);
    assert.ok(Array.isArray(style.fill.repeat) && style.fill.repeat[0] > 1, `${kind} repeats`);
  }
});

test('an observed, normal cell has no fill, only a faint outline (not "clear", just not alarming)', () => {
  const look = createGnssLook({ createCanvas: fakeCanvasFactory().createCanvas });
  const normal = look.style('normal');
  assert.equal(normal.fill, null);
  assert.ok(normal.outline);
});

test('each pattern is drawn once and reused: the same key and canvas every time', () => {
  const { createCanvas, made } = fakeCanvasFactory();
  const look = createGnssLook({ createCanvas });
  const a = look.style('sparse').fill.image;
  const b = look.style('sparse').fill.image;
  assert.equal(a.key, b.key);
  assert.equal(a.canvas, b.canvas);
  look.style('medium');
  look.style('no-data');
  assert.equal(made.length, 3, 'three patterns, three canvases');
  const keys = new Set(['medium', 'sparse', 'no-data'].map((k) => look.style(k).fill.image.key));
  assert.equal(keys.size, 3, 'distinct keys, so each is distinct content');
});

test('the patterns are really drawn: dots are circles, hatching and cross-hatching are lines', () => {
  const { createCanvas } = fakeCanvasFactory();
  const look = createGnssLook({ createCanvas });
  const calls = (kind) => look.style(kind).fill.image.canvas.ctx.log.map((c) => c.m);
  assert.ok(calls('medium').includes('arc') && calls('medium').includes('fill'));
  assert.ok(calls('sparse').includes('lineTo') && calls('sparse').includes('stroke'));
  const lines = (kind) => calls(kind).filter((m) => m === 'lineTo').length;
  assert.ok(lines('no-data') > lines('sparse'), 'cross-hatching has more lines than hatching');
});

test('a pattern tile is a power-of-two size so it repeats without a seam', () => {
  const { createCanvas } = fakeCanvasFactory();
  const look = createGnssLook({ createCanvas });
  const { canvas } = look.style('sparse').fill.image;
  assert.equal(canvas.width, canvas.height);
  assert.ok((canvas.width & (canvas.width - 1)) === 0, `size ${canvas.width}`);
});

test('with no canvas available it falls back to flat colour, never throws', () => {
  const look = createGnssLook({ createCanvas: () => null });
  for (const kind of ['medium', 'sparse', 'no-data']) {
    const style = look.style(kind);
    assert.ok(style.fill && !style.fill.image, `${kind} is a flat colour`);
  }
  assert.equal(look.style('normal').fill, null);
});
