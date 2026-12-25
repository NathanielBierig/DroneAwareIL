import { creditFromMarkup } from '../render/creditMarkup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DATA_CREDITS } from './dataCredits.js';
import { bindFakeCesiumCredits } from '../testSupport/fakeCreditsPort.mjs';

test('every credit carries a unique key and some markup to render', () => {
  const keys = DATA_CREDITS.map((entry) => entry.key);
  assert.equal(
    new Set(keys).size,
    keys.length,
    'a duplicate key would silently shadow one provider’s credit',
  );
  for (const entry of DATA_CREDITS) {
    assert.ok(entry.key, 'a credit without a key cannot be registered');
    assert.ok(
      entry.html && entry.html.trim().length > 0,
      `credit ${entry.key} has nothing to show`,
    );
  }
});

test('adsbdb is credited and carries its published route-data restriction', () => {
  const credit = DATA_CREDITS.find((entry) => entry.key === 'adsbdb');
  assert.ok(
    credit,
    'adsbdb supplies aircraft type and routes and must be credited',
  );
  // adsbdb publishes this restriction for its route data. Pin the provider's
  // credits and restriction here so a later edit cannot silently remove them.
  assert.match(credit.html, /David Taylor, Edinburgh/);
  assert.match(credit.html, /Jim Mason, Glasgow/);
  assert.match(
    credit.html,
    /may not be\s+copied, published, or incorporated into other databases/,
  );
  assert.match(credit.html, /explicit permission of David J Taylor, Edinburgh/);
  assert.match(credit.html, /PlaneBase/);
  assert.match(credit.html, /Guillaume Michel/);
  assert.match(credit.html, /href="https:\/\/www\.adsbdb\.com"/);
});

test('Planespotters is credited with a plain followable link', () => {
  const credit = DATA_CREDITS.find((entry) => entry.key === 'planespotters');
  assert.ok(credit, 'the tracked aircraft photos come from Planespotters');
  assert.match(credit.html, /href="https:\/\/www\.planespotters\.net"/);
  assert.doesNotMatch(credit.html, /nofollow/);
});

test('OpenStreetMap has one generic data credit with separate tile and names distributors', () => {
  const osm = DATA_CREDITS.filter((entry) =>
    entry.html.includes('openstreetmap.org/copyright'),
  );
  assert.equal(osm.length, 1);
  assert.equal(osm[0].key, 'openstreetmap');
  assert.match(osm[0].html, /Map and place data/);
  assert.match(osm[0].html, /© OpenStreetMap contributors/);
  assert.match(
    DATA_CREDITS.find((entry) => entry.key === 'openfreemap').html,
    /Vector tiles:/,
  );
  assert.equal(
    DATA_CREDITS.find((entry) => entry.key === 'overture-military-names'),
    undefined,
    'the military names pack was removed',
  );
});

test('inline OSM attribution persists until its last display owner leaves', async (t) => {
  const { showOsmCredit, hideOsmCredit } = await import('./dataCredits.js');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const visible = new Set();
  const viewer = bindFakeCesiumCredits({
    creditDisplay: {
      addStaticCredit: (c) => visible.add(c),
      removeStaticCredit: (c) => visible.delete(c),
    },
    scene: { requestRender() {} },
  });
  assert.equal(showOsmCredit(viewer, 'alpr'), true);
  assert.equal(showOsmCredit(viewer, 'alpr'), false);
  assert.equal(visible.size, 1);
  assert.match(
    [...visible][0].html,
    /href="https:\/\/www.openstreetmap.org\/copyright"/,
  );
  assert.match([...visible][0].html, />© OpenStreetMap</);
  assert.ok([...visible][0].showOnScreen);
  t.mock.timers.tick(60000);
  assert.equal(visible.size, 1);
  showOsmCredit(viewer, 'traffic', { openMapTiles: true });
  assert.equal(visible.size, 2);
  hideOsmCredit(viewer, 'alpr');
  assert.equal(visible.size, 2, 'traffic still owns both credits');
  showOsmCredit(viewer, 'places');
  hideOsmCredit(viewer, 'traffic');
  assert.equal(
    visible.size,
    1,
    'bundled data does not retain the tile distributor',
  );
  hideOsmCredit(viewer, 'places');
  assert.equal(visible.size, 0);
  assert.equal(hideOsmCredit(viewer, 'places'), false);
  showOsmCredit(viewer, 'alpr');
  assert.equal(visible.size, 1, 'reenabling restores the short credit');
});

test('tile attribution follows source changes and viewers have independent ownership', async () => {
  const { showOsmCredit, hideOsmCredit } = await import('./dataCredits.js');
  const create = () => {
    const credits = new Set();
    return bindFakeCesiumCredits({
      credits,
      creditDisplay: {
        addStaticCredit: (c) => credits.add(c),
        removeStaticCredit: (c) => credits.delete(c),
      },
    });
  };
  const a = create(),
    b = create();
  showOsmCredit(a, 'installations', { openMapTiles: true });
  showOsmCredit(b, 'installations');
  assert.equal(a.credits.size, 2);
  assert.equal(b.credits.size, 1);
  showOsmCredit(a, 'installations');
  assert.equal(a.credits.size, 1, 'wide names no longer use tiles');
  hideOsmCredit(a, 'installations');
  assert.equal(a.credits.size, 0);
  assert.equal(b.credits.size, 1);
});

test('each source is one line in the list, its licence and disclaimer links beside it', async () => {
  const { registerDataCredits } = await import('./dataCredits.js');
  const { DRONE_MAP_CREDITS } = await import('./droneMapCredits.js');
  for (const entry of [...DATA_CREDITS, ...DRONE_MAP_CREDITS]) {
    const shown = [];
    const viewer = bindFakeCesiumCredits({
      creditDisplay: {
        addStaticCredit: (c) => shown.push(c),
        removeStaticCredit() {},
      },
    });
    registerDataCredits(viewer, [entry]);
    assert.equal(shown.length, 1, `${entry.key} is one line`);
    const [{ html, showOnScreen }] = shown;
    assert.ok(!showOnScreen, `${entry.key} belongs in the attribution list`);
    // Word for word: the same text and the same links as the source wrote.
    assert.equal(
      creditFromMarkup(html).text,
      creditFromMarkup(entry.html).text,
      entry.key,
    );
    // Node resolves the bundled downloads to file: URLs, which are never links.
    const links = (markup) =>
      markup.match(/<a\b[^>]*href="(?!file:)/g)?.length ?? 0;
    assert.equal(links(html), links(entry.html), `${entry.key} links`);
  }
});

test('data credits go through the renderer to the attribution list', async () => {
  const { registerDataCredits, registerDynamicCredit, WOF_CREDIT } =
    await import('./dataCredits.js');
  const shown = [];
  const viewer = bindFakeCesiumCredits({
    creditDisplay: {
      addStaticCredit: (c) => shown.push(c),
      removeStaticCredit() {},
    },
  });
  const credits = DATA_CREDITS.filter((entry) =>
    ['openstreetmap'].includes(entry.key),
  );
  registerDataCredits(viewer, credits);
  assert.equal(shown.length, 1);
  assert.ok(shown.every((credit) => !credit.showOnScreen));
  const odbl = shown.find((credit) => credit.html.includes('opendatacommons'));
  assert.match(odbl.html, /href="https:\/\/opendatacommons.org/);
  // As the source wrote it: only the licence's name is the link.
  assert.match(odbl.html, /\(<a [^>]*>ODbL<\/a>\)/);
  assert.equal(registerDynamicCredit(viewer, WOF_CREDIT), true);
  assert.equal(registerDynamicCredit(viewer, WOF_CREDIT), true);
  assert.equal(shown.length, 2, 'a dynamic credit is added once');
  assert.match(shown[1].html, /Neighborhood boundaries/);
  assert.equal(registerDynamicCredit({}, { key: 'none', html: 'x' }), false);
});
