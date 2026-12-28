import { setLocale } from '../../i18n/index.js';
// Ticket 11: clicking a purple hex explains it. Before the fix the hexes were
// drawn unpickable and the layer listened to no clicks, so a click on a purple
// hex gave no GNSS answer at all (and nothing whatsoever with zones off).
import assert from 'node:assert/strict';
import test from 'node:test';
import { replayPackGrid, smallReplayCellIds } from './replay.js';
import { REGION_BBOX } from '../../config/region.js';
import { fromDegrees } from '../../geo/ellipsoid.js';
import { bindFakeDraw } from '../../testSupport/fakeDrawPort.mjs';
import {
  createGnssIntegrityLayer,
  gnssCellKey,
  GNSS_HEX_CARD_SOURCE_ID,
} from './index.js';

const HOUR = 60 * 60 * 1000;
const MIN = 60 * 1000;
const anchor = { latitude: 32, longitude: 35 };

const fakeCanvas = (width, height) => {
  const ctx = {};
  for (const m of [
    'clearRect',
    'beginPath',
    'moveTo',
    'lineTo',
    'stroke',
    'arc',
    'fill',
  ])
    ctx[m] = () => {};
  return { width, height, getContext: () => ctx };
};

/** One hex of each live look (as in lookLayer.test.mjs). */
const cells = () => [
  {
    id: gnssCellKey(32, 35),
    aircraft: 12,
    degraded: 6,
    flaggedAgoMs: 45 * MIN,
    observedAgoMs: 0,
  },
  {
    id: gnssCellKey(31, 35),
    aircraft: 12,
    degraded: 6,
    flaggedAgoMs: 6 * HOUR,
    observedAgoMs: 6 * HOUR,
  },
  {
    id: gnssCellKey(30, 35),
    aircraft: 12,
    degraded: 6,
    flaggedAgoMs: 6 * HOUR,
    observedAgoMs: MIN,
  },
  // Busy hex, one short episode: the 24 h level is low, but it is drawn purple.
  {
    id: gnssCellKey(30.5, 34.8),
    aircraft: 200,
    degraded: 3,
    flaggedAgoMs: HOUR,
    observedAgoMs: 0,
  },
  {
    id: gnssCellKey(33, 35.5),
    aircraft: 12,
    degraded: 0,
    flaggedAgoMs: null,
    observedAgoMs: 0,
  },
];

async function setup({ withHost = true, clock, cardOnTop = false } = {}) {
  const viewer = {};
  const { unbind } = bindFakeDraw(viewer);
  let handler = null;
  const published = [];
  const options = {
    source: {
      getSnapshot: async () => ({
        rows: [],
        ageMs: 0,
        stale: false,
        window: {
          windowMs: 24 * HOUR,
          filledMs: 24 * HOUR,
          filling: false,
          cells: cells(),
        },
      }),
    },
    viewAnchor: () => anchor,
    createCanvas: fakeCanvas,
    coverageBbox: REGION_BBOX,
    ...(clock ? { now: clock } : {}),
  };
  if (withHost)
    Object.assign(options, {
      overlayHost: {
        setEntries: (source, entries) => published.push({ source, entries }),
        setVisible() {},
        clearSource: (source) => published.push({ source, entries: [] }),
      },
      inputFor: () => ({
        onClick(fn) {
          handler = fn;
          return () => {
            handler = null;
          };
        },
      }),
      picking: {
        clickCard: () =>
          cardOnTop ? { sourceId: 'other', entryId: 'x' } : null,
      },
    });
  const layer = createGnssIntegrityLayer(options);
  layer.init(viewer);
  layer.enable();
  await layer.update(viewer);
  const click = (lat, lon, over = {}) =>
    handler?.({
      topHit: null,
      drawHit: null,
      screenPosition: { x: 1, y: 1 },
      ground: () => fromDegrees(lon, lat, 0),
      ...over,
    });
  const card = () => published.at(-1)?.entries?.[0] ?? null;
  return {
    layer,
    click,
    card,
    published,
    hasHandler: () => Boolean(handler),
    done: () => (layer.disable(), unbind()),
  };
}

const text = (card) => [card.title, ...card.details].join(' | ');

test('a solid purple hex answers a click: what the colour means and when it was last seen', async () => {
  const s = await setup();
  s.click(32, 35);
  const card = s.card();
  s.done();
  assert.ok(card, 'the click on a purple hex shows a card');
  assert.equal(s.published.at(-1).source, GNSS_HEX_CARD_SOURCE_ID);
  assert.match(card.title, /Interference indicators in the last 3 h/);
  assert.match(text(card), /Indicators last seen 45m ago/);
  assert.equal(
    card.edgeFade,
    'none',
    'a hex clicked near the edge gets a readable card',
  );
});

test('the striped and outlined purple hexes answer too, with their own look names', async () => {
  const s = await setup();
  s.click(31, 35);
  const unseen = s.card();
  s.click(30, 35);
  const cleared = s.card();
  s.done();
  assert.match(unseen.title, /Indicators earlier in 24 h, no aircraft since/);
  assert.match(text(unseen), /last seen 6h ago/);
  assert.match(
    cleared.title,
    /Indicators earlier in 24 h, newer reports looked normal/,
  );
  assert.match(text(cleared), /last seen 6h ago/);
});

test('a hex drawn purple by a short episode answers, even when its 24 h level is low', async () => {
  const s = await setup();
  s.click(30.5, 34.8);
  const card = s.card();
  s.done();
  assert.ok(card);
  assert.match(text(card), /last seen 60m ago/);
});

test('the last-seen time keeps ageing after the answer came', async () => {
  let t = 1_000_000;
  const s = await setup({ clock: () => t });
  t += 30 * MIN;
  s.click(32, 35);
  const card = s.card();
  s.done();
  assert.match(text(card), /last seen 75m ago/);
});

test('the card claims no cause: indicators, not a diagnosis', async () => {
  const s = await setup();
  for (const [lat, lon] of [
    [32, 35],
    [31, 35],
    [30, 35],
  ]) {
    s.click(lat, lon);
    const words = text(s.card());
    assert.match(words, /not a diagnosis/);
    assert.doesNotMatch(words, /\bjamm|\bspoof|transmitter|attack|military/i);
  }
  s.done();
});

test('a click on a hex that is not purple, or off every hex, shows no GNSS card', async () => {
  const s = await setup();
  s.click(32, 35);
  s.click(33, 35.5);
  assert.equal(s.card(), null, 'a normal hex clears the card');
  s.click(32, 35);
  s.click(34.5, 33.2);
  assert.equal(s.card(), null, 'empty ground clears the card');
  s.done();
});

test('a card or label painted on top takes the click, as for the zone layer', async () => {
  const s = await setup({ cardOnTop: true });
  s.click(32, 35);
  assert.equal(s.card(), null);
  s.done();
});

test('the click listener lives only while the layer is on', async () => {
  const s = await setup();
  assert.ok(s.hasHandler());
  s.layer.disable();
  assert.ok(!s.hasHandler(), 'off: no listener');
  assert.equal(s.card(), null, 'off: the card is cleared');
});

test('without an overlay host (tests, other pages) the layer still works and listens to nothing', async () => {
  const s = await setup({ withHost: false });
  assert.ok(!s.hasHandler());
  s.done();
});

test('on a recorded day a purple hex answers with the recorded hour, still no cause', async () => {
  const viewer = {};
  const { unbind } = bindFakeDraw(viewer);
  let handler = null;
  const published = [];
  const busy = smallReplayCellIds().indexOf(gnssCellKey(32, 35, 5));
  const layer = createGnssIntegrityLayer({
    source: { getSnapshot: async () => ({ rows: [], ageMs: 0, stale: false }) },
    viewAnchor: () => anchor,
    coverageBbox: REGION_BBOX,
    createCanvas: fakeCanvas,
    replay: {
      days: [{ day: '2025-06-13', label: '13 Jun 2025', kind: 'comparison' }],
      loadPack: async () => ({
        ...replayPackGrid(),
        day: '2025-06-13',
        hours: { 7: [[busy, 12, 6, 0]] },
      }),
    },
    overlayHost: {
      setEntries: (source, entries) => published.push(entries),
      setVisible() {},
      clearSource() {},
    },
    inputFor: () => ({
      onClick: (fn) => ((handler = fn), () => (handler = null)),
    }),
    picking: { clickCard: () => null },
  });
  layer.init(viewer);
  layer.enable();
  layer.setReplay({ day: '2025-06-13', hour: 7 });
  await layer.whenReplayIdle();
  handler({
    screenPosition: { x: 1, y: 1 },
    ground: () => fromDegrees(35, 32, 0),
  });
  const card = published.at(-1)[0];
  layer.disable();
  unbind();
  assert.match(card.title, /Interference indicators in the last 3 h/);
  assert.match(
    card.details.join(' '),
    /share 42% within 20 km, that day up to this hour/,
  );
  assert.match(card.details.join(' '), /13 Jun 2025, 07:00 UTC/);
  assert.match(card.details.join(' '), /not a diagnosis/);
});

test('a hex card closes when a replay starts, changes hour or ends (issue 84)', async () => {
  const viewer = {};
  const { unbind } = bindFakeDraw(viewer);
  let handler = null;
  const published = [];
  const busy = smallReplayCellIds().indexOf(gnssCellKey(32, 35, 5));
  const layer = createGnssIntegrityLayer({
    source: {
      getSnapshot: async () => ({
        rows: [],
        ageMs: 0,
        stale: false,
        window: {
          windowMs: 24 * HOUR,
          filledMs: 24 * HOUR,
          filling: false,
          cells: cells(),
        },
      }),
    },
    viewAnchor: () => anchor,
    coverageBbox: REGION_BBOX,
    createCanvas: fakeCanvas,
    replay: {
      days: [{ day: '2025-06-13', label: '13 Jun 2025', kind: 'comparison' }],
      loadPack: async () => ({
        ...replayPackGrid(),
        day: '2025-06-13',
        hours: { 7: [[busy, 12, 6, 0]], 8: [[busy, 12, 6, 0]] },
      }),
    },
    overlayHost: {
      setEntries: (source, entries) => published.push(entries),
      setVisible() {},
      clearSource() {},
    },
    inputFor: () => ({
      onClick: (fn) => ((handler = fn), () => (handler = null)),
    }),
    picking: { clickCard: () => null },
  });
  layer.init(viewer);
  layer.enable();
  await layer.update(viewer);
  const open = () => {
    handler({
      screenPosition: { x: 1, y: 1 },
      ground: () => fromDegrees(35, 32, 0),
    });
    assert.equal(published.at(-1).length, 1, 'a card is open');
  };

  open(); // on live data
  layer.setReplay({ day: '2025-06-13', hour: 7 });
  await layer.whenReplayIdle();
  assert.equal(published.at(-1).length, 0, 'closed when the replay starts');

  open();
  layer.setParams({ replayHour: 8 });
  assert.equal(published.at(-1).length, 0, 'closed when the hour changes');

  open();
  await layer.clearReplay();
  assert.equal(published.at(-1).length, 0, 'closed when the replay ends');
  layer.disable();
  unbind();
});

test('an open hex card changes language, and a closed one stays closed (issue 120)', async () => {
  const s = await setup();
  s.click(32, 35);
  const english = s.card().title;
  setLocale('he');
  const hebrew = s.card().title;
  setLocale('en');
  assert.notEqual(hebrew, english);
  assert.equal(s.card().title, english);
  s.card().onDismiss();
  const count = s.published.length;
  setLocale('he');
  setLocale('en');
  s.done();
  assert.equal(s.published.length, count, 'closed stays closed');
});
