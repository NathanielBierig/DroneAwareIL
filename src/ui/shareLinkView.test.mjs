import '../testSupport/registerDom.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { rememberSpot, restoreLinkView } from './shareLinkView.js';
import { bindIntroCard } from './introCard.js';
import {
  BRIEF_AT_EVENT,
  BRIEF_SPOT_EVENT,
  GO_TO_EVENT,
  briefSpotAnnouncer,
} from '../regionSidebar/briefAt.js';
import { createApplicationDroneAirspace } from '../app/layers/droneAirspace.js';

const SPOT = { lat: 32.2205, lon: 35.2568 };
const REPLAY = { day: '2023-10-16', hour: 11 };
const VIEW = { spot: SPOT, replay: REPLAY };

function page({ enabled = false, known = true, replaying = null } = {}) {
  const log = [];
  const win = new EventTarget();
  for (const type of [GO_TO_EVENT, BRIEF_AT_EVENT])
    win.addEventListener(type, (e) => log.push([type, e.detail]));
  let choice = replaying ? 1 : 0;
  const layer = {
    replayChoice: () => choice,
    // What the person presses: a day, Live, or the layer's switch.
    choose: () => (choice += 1),
    async setReplay(replay) {
      const mine = ++choice;
      log.push(['setReplay', replay]);
      await layer.pack;
      return mine === choice && known;
    },
  };
  const dataManager = {
    layers: new Map([['gnss-integrity', { module: layer }]]),
    isEffectivelyEnabled: () => enabled,
    async toggle(id) {
      log.push(['toggle', id]);
    },
  };
  // As the briefing form does when a clicked or shared spot reaches it.
  const spots = rememberSpot(win);
  win.addEventListener(BRIEF_AT_EVENT, ({ detail }) =>
    win.dispatchEvent(new CustomEvent(BRIEF_SPOT_EVENT, { detail })),
  );
  return { log, win, dataManager, layer, spots };
}

test('the recorded day is shown, then the spot, without moving the camera', async () => {
  const p = page();
  assert.equal(await restoreLinkView({ ...p, linkView: VIEW }), true);
  assert.deepEqual(p.log, [
    ['toggle', 'gnss-integrity'],
    ['setReplay', REPLAY],
    [GO_TO_EVENT, { ...SPOT, keepView: true, fromLink: true }],
    [BRIEF_AT_EVENT, { ...SPOT, keepView: true, fromLink: true }],
  ]);
  // So sharing again carries it.
  assert.deepEqual(p.spots.get(), { lat: SPOT.lat, lon: SPOT.lon });
});

test('a day that cannot be shown leaves the plain live map and says so', async () => {
  const p = page({ enabled: true, known: false });
  assert.equal(await restoreLinkView({ ...p, linkView: VIEW }), false);
  assert.deepEqual(p.log, [['setReplay', REPLAY]]);
});

test('a bad link touches nothing; a live link never starts a replay', async () => {
  const bad = page();
  assert.equal(
    await restoreLinkView({ ...bad, linkView: { bad: true } }),
    false,
  );
  assert.deepEqual(bad.log, []);
  const live = page();
  await restoreLinkView({ ...live, linkView: { spot: SPOT, replay: null } });
  assert.deepEqual(
    live.log.map(([name]) => name),
    [GO_TO_EVENT, BRIEF_AT_EVENT],
  );
});

test('what the person chose themselves wins over the link', async () => {
  const picked = page();
  picked.win.dispatchEvent(
    new CustomEvent(BRIEF_AT_EVENT, { detail: { lat: 31.5, lon: 35.1 } }),
  );
  picked.log.length = 0;
  await restoreLinkView({ ...picked, linkView: { spot: SPOT, replay: null } });
  assert.deepEqual(picked.log, []);
  const replaying = page({ replaying: true });
  await restoreLinkView({ ...replaying, linkView: VIEW });
  assert.ok(!replaying.log.some(([name]) => name === 'setReplay'));
});

test('something picked while the link day loads is not a bad link', async () => {
  const p = page({ enabled: true });
  let loaded;
  p.layer.pack = new Promise((resolve) => (loaded = resolve));
  const restored = restoreLinkView({ ...p, linkView: VIEW });
  p.layer.choose();
  loaded();
  assert.equal(await restored, true);
});

test('a choice still loading when the link restores is not overridden', async () => {
  const p = page({ enabled: true });
  p.layer.choose();
  assert.equal(await restoreLinkView({ ...p, linkView: VIEW }), true);
  assert.deepEqual(
    p.log.map(([name]) => name),
    [GO_TO_EVENT, BRIEF_AT_EVENT],
  );
});

test('the remembered spot is the one the card is for', () => {
  const win = new EventTarget();
  const spots = rememberSpot(win);
  assert.equal(spots.get(), null);
  const say = (detail) =>
    win.dispatchEvent(new CustomEvent(BRIEF_SPOT_EVENT, { detail }));
  say({ lat: 32.8, lon: 35 });
  assert.deepEqual(spots.get(), { lat: 32.8, lon: 35 });
  // A spot with no briefing, or none at all: never the one before it.
  say({ lat: 48.85, lon: 2.29 });
  assert.equal(spots.get(), null);
  say({ lat: 32.8, lon: 35 });
  say(null);
  assert.equal(spots.get(), null);
});

test('a first visit announces no spot until one is asked for', () => {
  const win = new EventTarget();
  const said = [];
  win.addEventListener(BRIEF_SPOT_EVENT, (e) => said.push(e.detail));
  let opening = true;
  let spot = { lat: 32.0853, lon: 34.7818 };
  const announce = briefSpotAnnouncer(
    () => spot,
    () => opening,
  );
  announce(win);
  assert.deepEqual(said, []);
  opening = false;
  spot = { lat: 29.5577, lon: 34.9519 };
  announce(win);
  // Back to the opening place counts once something else was asked.
  opening = true;
  spot = { lat: 32.0853, lon: 34.7818 };
  announce(win);
  assert.equal(said.length, 2);
});

test('the reticle follows the card without moving the camera', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const layer = createApplicationDroneAirspace({
    source: { getSnapshot: async () => ({ rows: [] }) },
  });
  const calls = [];
  for (const name of ['markSpot', 'clearSpot', 'flyToSpot', 'keepSpotAbove'])
    layer[name] = () => calls.push(name);
  layer.spotInView = () => true;
  for (const detail of [SPOT, null])
    window.dispatchEvent(new CustomEvent(BRIEF_SPOT_EVENT, { detail }));
  t.mock.timers.tick(1);
  assert.deepEqual(calls, ['markSpot', 'clearSpot']);
});

test('pressing Brief on the opening place is asking for it', () => {
  const win = new EventTarget();
  const spots = rememberSpot(win);
  const announce = briefSpotAnnouncer(
    () => ({ lat: 32.0853, lon: 34.7818 }),
    () => true,
  );
  announce(win, false);
  assert.equal(spots.get(), null);
  announce(win, true);
  // So a link restoring later leaves the person's choice alone.
  assert.ok(spots.get());
});

test('turning the phone does not pan to a picked spot that was off the map', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  window.innerWidth = 390;
  const layer = createApplicationDroneAirspace({
    source: { getSnapshot: async () => ({ rows: [] }) },
  });
  const panned = [];
  layer.markSpot = () => {};
  layer.spotInView = () => false;
  layer.keepSpotVisible = () => panned.push(true);
  window.dispatchEvent(
    new CustomEvent(BRIEF_SPOT_EVENT, { detail: { lat: 29.5577, lon: 34.95 } }),
  );
  window.innerWidth = 667;
  window.dispatchEvent(new Event('resize'));
  t.mock.timers.tick(1000);
  assert.deepEqual(panned, []);
});

test('a spot from a link does not mark the first-visit card as read', () => {
  const stored = new Map();
  const storage = {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
  };
  const unbind = bindIntroCard({ document, storage, embedded: false });
  window.dispatchEvent(
    new CustomEvent(BRIEF_AT_EVENT, { detail: { ...SPOT, fromLink: true } }),
  );
  assert.ok(!document.getElementById('intro-layer'));
  assert.equal(stored.size, 0);
  unbind();
});

test('a link warning is drawn above the first-visit card', () => {
  const css = readFileSync('src/ui/styles/intro-card.css', 'utf8');
  const z = (selector) =>
    Number(css.split(selector)[1]?.match(/z-index: (\d+)/)?.[1]);
  assert.ok(
    z("body.intro-open #global-loading-status[data-state='error']") >
      z('body.mobile-shell .intro-layer'),
  );
});

test('the card moves down while a link warning shows', () => {
  const css = readFileSync('src/ui/styles/intro-card.css', 'utf8');
  const rules = css
    .split('}')
    .filter((rule) => rule.includes(':has(') && rule.includes('padding-top'));
  // Desktop and phone.
  assert.equal(rules.length, 2);
});

test('a shared spot sent before the card opens keeps it closed, unread', async () => {
  document.body.innerHTML = '<div id="loading-screen"></div>';
  const stored = new Map();
  const storage = {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
  };
  const unbind = bindIntroCard({ document, storage, embedded: false });
  window.dispatchEvent(
    new CustomEvent(BRIEF_AT_EVENT, { detail: { ...SPOT, fromLink: true } }),
  );
  document.getElementById('loading-screen').classList.add('hidden');
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(!document.getElementById('intro-layer'));
  assert.equal(stored.size, 0);
  unbind();
});

test('the map does not fly for a shared spot', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const layer = createApplicationDroneAirspace({
    source: { getSnapshot: async () => ({ rows: [] }) },
  });
  const calls = [];
  for (const name of ['markSpot', 'flyToSpot', 'keepSpotAbove'])
    layer[name] = () => calls.push(name);
  window.dispatchEvent(
    new CustomEvent(GO_TO_EVENT, { detail: { ...SPOT, keepView: true } }),
  );
  t.mock.timers.tick(1);
  assert.deepEqual(calls, ['markSpot', 'keepSpotAbove']);
});
