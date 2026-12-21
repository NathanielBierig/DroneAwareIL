import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { hexColor } from '../../render/color.js';
import {
  GNSS_LOOK_KINDS,
  GNSS_RECENT_MS,
  GNSS_VIOLET,
  createGnssLook,
  lookKind,
  recencyKind,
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

test('the kinds are exactly the ones the legends explain (level looks, then recency looks)', () => {
  assert.deepEqual([...GNSS_LOOK_KINDS], [
    'high', 'medium', 'normal', 'sparse', 'no-data',
    'recent', 'earlier-unseen', 'earlier-cleared',
  ]);
});

const H = 60 * 60 * 1000;
const seen = { state: 'observed' };
const cell = { id: 'x', level: 'low' };

test('recencyKind: the recent window is 3 hours by default', () => {
  assert.equal(GNSS_RECENT_MS, 3 * H);
});

test('recencyKind: flagged in the last 3 hours is solid, right up to the edge', () => {
  assert.equal(recencyKind(seen, cell, { flaggedAgoMs: 0, observedAgoMs: 0 }), 'recent');
  assert.equal(recencyKind(seen, cell, { flaggedAgoMs: 3 * H, observedAgoMs: 0 }), 'recent');
});

test('recencyKind: flagged earlier with no aircraft since is striped; >= tolerates clamping', () => {
  assert.equal(recencyKind(seen, cell, { flaggedAgoMs: 5 * H, observedAgoMs: 5 * H }), 'earlier-unseen');
  assert.equal(recencyKind(seen, cell, { flaggedAgoMs: 5 * H, observedAgoMs: 5 * H + 1 }), 'earlier-unseen');
});

test('recencyKind: flagged earlier and newer reports looked fine is the faint outline', () => {
  assert.equal(recencyKind(seen, cell, { flaggedAgoMs: 5 * H, observedAgoMs: 60_000 }), 'earlier-cleared');
});

test('recencyKind: never flagged shows data with no purple, whatever the 24-hour level', () => {
  assert.equal(recencyKind(seen, cell, { flaggedAgoMs: null, observedAgoMs: 0 }), 'normal');
  assert.equal(recencyKind(seen, { level: 'medium' }, { flaggedAgoMs: null, observedAgoMs: 0 }), 'normal');
});

test('recencyKind: too few aircraft and nothing flagged is nothing, never normal', () => {
  assert.equal(recencyKind({ state: 'sparse' }, cell, { flaggedAgoMs: null, observedAgoMs: 0 }), 'sparse');
  assert.equal(recencyKind({ state: 'no-data' }, null, undefined), 'no-data');
  assert.equal(recencyKind(seen, null, undefined), 'no-data');
});

test('recencyKind: the recent window is tunable', () => {
  const age = { flaggedAgoMs: 2 * H, observedAgoMs: 0 };
  assert.equal(recencyKind(seen, cell, age, 1 * H), 'earlier-cleared');
  assert.equal(recencyKind(seen, cell, age, 6 * H), 'recent');
});

test('the four drawn recency looks are told apart by fill, pattern and outline', () => {
  const { createCanvas } = fakeCanvasFactory();
  const look = createGnssLook({ createCanvas });
  const recent = look.style('recent');
  const unseen = look.style('earlier-unseen');
  const cleared = look.style('earlier-cleared');
  const normal = look.style('normal');
  assert.deepEqual(recent.fill, hexColor(GNSS_VIOLET.high, 0.38));
  assert.match(unseen.fill.image.key, /stripes/);
  assert.equal(cleared.fill, null);
  assert.equal(normal.fill, null);
  assert.deepEqual(cleared.outline.slice(0, 3), hexColor(GNSS_VIOLET.faint).slice(0, 3));
  assert.ok(cleared.outlineWidth > normal.outlineWidth, 'the faint outline is wider than slate');
  const calls = unseen.fill.image.canvas.ctx.log.map((c) => c.m);
  assert.ok(calls.includes('lineTo') && calls.includes('stroke'), 'stripes are drawn lines');
});

test('high is a solid violet fill and medium is dots; sparse and no-data are faint hairline outlines, no fill', () => {
  const { createCanvas } = fakeCanvasFactory();
  const look = createGnssLook({ createCanvas });
  const high = look.style('high');
  assert.deepEqual(high.fill, hexColor(GNSS_VIOLET.high, 0.38));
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
  look.style('recent');
  look.style('earlier-cleared');
  assert.equal(made.length, 1, 'only the dots pattern is a canvas here');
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

test('the three days: a see-through fill, and coverage outlines stay ranked', () => {
  // docs/superpowers/specs/2026-12-14-gnss-three-days-design.md
  const look = createGnssLook({ createCanvas: () => null });
  const high = look.style('recent');
  assert.equal(high.fill[3], 0.38);
  assert.equal(high.outlineWidth, 2);
  const edge = (kind) => look.style(kind).outline[3];
  assert.ok(edge('normal') <= 0.5, 'a quiet day is not a bright honeycomb');
  assert.ok(edge('normal') > edge('sparse'));
  assert.ok(edge('sparse') > edge('no-data'));
});

test('the quiet-day note counts flagged hexes and never says clear', async () => {
  const { gnssNoteText } = await import('../../ui/gnssNote.js');
  const quiet = gnssNoteText({ observed: 20, recent: 0, hours: 3 });
  assert.match(quiet, /No interference indicators seen in the last 3 h/);
  assert.match(quiet, /Not a clearance/);
  assert.match(gnssNoteText({ observed: 20, recent: 2, hours: 3 }), /2 areas/);
  assert.match(gnssNoteText({ observed: 20, recent: 1, hours: 3 }), /1 area\b/);
  // Busy days speak for themselves, and no data is never a quiet day.
  assert.equal(gnssNoteText({ observed: 20, recent: 3, hours: 3 }), '');
  assert.equal(gnssNoteText({ observed: 0, recent: 0, hours: 3 }), '');
  assert.equal(gnssNoteText(null), '');
});

// Issue 34: on desktop `body` is the map pane, so an offset that adds the
// Conditions sidebar's width pushes the note off the left edge.
test('the map note is placed from the map pane and clear of the dock', () => {
  const css = readFileSync(
    new URL('../../ui/styles/calm.css', import.meta.url),
    'utf8',
  ).replace(/\r\n/g, '\n');
  const rule = css.match(/\n\.gnss-note \{[^}]*\}/)[0];
  assert.match(rule, /\n\s*right: 12px;/);
  assert.match(rule, /max-width:[^;]*--side-dock-edge/);
  assert.match(css, /#left-panel-stack \{\n\s*bottom: 112px !important;/);
});

// Issue 56: the share tiers live in one helper, used by the map and the brief.
test('share tiers: up to 10% low, over 10 to 20% medium, over 20% high, on the shown number', async () => {
  const { gnssShare, gnssShareLevel } = await import('./records.js');
  const { shareKind } = await import('./look.js');
  assert.equal(gnssShareLevel(10), 'low');
  assert.equal(gnssShareLevel(10.1), 'medium');
  assert.equal(gnssShareLevel(20), 'medium');
  assert.equal(gnssShareLevel(20.1), 'high');
  // 11 of 100 degraded is 10% after the discount; 21 of 100 is 20%.
  assert.deepEqual(gnssShare(100, 11), { percent: 10, level: 'low' });
  assert.deepEqual(gnssShare(100, 21), { percent: 20, level: 'medium' });
  // 501 of 2499 is 20.008%: shown as 20.0, so medium on both sides.
  assert.deepEqual(gnssShare(2499, 501), { percent: 20, level: 'medium' });
  // The one-aircraft discount: 2 of 8 is 12.5%, never 25%.
  assert.deepEqual(gnssShare(8, 2), { percent: 12.5, level: 'medium' });
  for (const [percent, kind] of [[10, 'share-low'], [20, 'share-mid'], [20.1, 'share-high']])
    assert.equal(shareKind({ percentDegraded: percent }, 0), kind);
});
