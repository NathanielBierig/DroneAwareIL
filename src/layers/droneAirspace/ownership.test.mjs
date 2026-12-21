import assert from 'node:assert/strict';
import test from 'node:test';
import { createDroneAirspaceLayer } from './index.js';
import { cssColor } from '../../render/color.js';
import { droneAirspaceAccent } from './cards.js';
import { layerFeedState } from '../../data/feedState.js';
import { clickCard } from '../../data/pickRegistry.js';
import { fakeInputUnderLabel } from '../../input/testDoubles.mjs';
import { bindFakeDraw } from '../../testSupport/fakeDrawPort.mjs';
import { fakeCameraPort } from '../../testSupport/fakeCameraPort.mjs';

// The fills set of the layer the last harness made: zone picks name it.
let fillsSetId = null;
/** A Cesium pick of a zone's fill, as the draw port makes it. */
const zonePick = (id) => ({ id: { set: fillsSetId, id } });
const liveSet = (draw, suffix) =>
  [...draw.sets.values()].find(
    (record) => !record.disposed && record.spec.id.endsWith(suffix),
  );

function harness(
  source,
  { pick = () => null, cardHit = () => null, camera = null } = {},
) {
  const overlay = { entries: new Map(), visible: null };
  const owners = new Map();
  const viewer = { scene: { pick } };
  const { draw } = bindFakeDraw(viewer, camera ? { camera: camera.port } : {});
  const input = fakeInputUnderLabel(viewer);
  const clicks = {
    handler: (click) => input.click(click.position),
    // Only the label's own overlay handler is left.
    get destroyed() {
      return input.input.subscriberCount() === 1 ? 1 : 0;
    },
  };
  const layer = createDroneAirspaceLayer({
    source,
    overlayHost: {
      setEntries(sourceId, entries) {
        overlay.entries.set(sourceId, entries);
      },
      setVisible(sourceId, visible) {
        overlay.visible = visible;
      },
      clearSource(sourceId) {
        overlay.entries.delete(sourceId);
      },
      hitTest: (x, y, options) => cardHit(x, y, options),
    },
    inputFor: () => input.input,
    picking: {
      resolvePickId: (picked) => picked?.id?.id ?? picked?.id ?? null,
      isOwnedByOtherLayer: (layerId, pickedId) =>
        String(pickedId).startsWith('other-layer:'),
      registerPickOwner: (layerId, predicate) => owners.set(layerId, predicate),
      unregisterPickOwner: (layerId) => owners.delete(layerId),
      // The card on top at a click, as the registry answers from the host.
      // A mission label painted over everything comes first.
      clickCard: (click) =>
        clickCard(click) ??
        cardHit(click.screenPosition?.x, click.screenPosition?.y, {}),
    },
  });
  layer.init(viewer);
  layer.enable(viewer);
  fillsSetId = liveSet(draw, ':fills').spec.id;
  return {
    layer,
    viewer,
    draw,
    fills: () => liveSet(draw, ':fills'),
    lines: () => liveSet(draw, ':lines'),
    merged: () => liveSet(draw, ':merged'),
    overlay,
    clicks,
    owners,
    /** A label painted over the map: while `over`, it takes each click. */
    label: input.label,
  };
}

const ring = [
  [-77.04, 38.89],
  [-77.03, 38.89],
  [-77.03, 38.9],
  [-77.04, 38.89],
];
const row = {
  stableId: '310',
  name: 'P-56',
  typeCode: 'P',
  type: 'Prohibited',
  lowerAltitude: 'SFC',
  upperAltitude: '18,000 ft MSL',
  timesOfUse: 'CONTINUOUS',
  agency: null,
  city: 'WASHINGTON',
  state: 'DC',
  polygons: [[ring]],
};

test('each zone polygon draws as one clamped fill with its draped boundary', async () => {
  const h = harness({
    getSnapshot: async () => [
      row,
      { ...row, stableId: '400', typeCode: 'R', polygons: [[ring], [ring]] },
    ],
  });
  assert.equal(await h.layer.update(h.viewer), true);
  const ids = [
    'drone-airspace:310:0',
    'drone-airspace:400:0',
    'drone-airspace:400:1',
  ];
  assert.deepEqual([...h.fills().items.keys()], ids, 'zone fill missing');
  const outlineIds = [...h.lines().items.keys()];
  assert.ok(outlineIds.length >= 1, 'merged outline missing');
  assert.ok(
    outlineIds.every((id) => id.startsWith('drone-airspace:merged:')),
    `outlines are merged per tier: ${outlineIds}`,
  );
  assert.equal(h.fills().show, true);
  const fill = h.fills().items.get(ids[0]);
  assert.equal(fill.height, 'clampGround');
  assert.equal(fill.geometry.kind, 'polygon');
  assert.equal(fill.fill[3], 0.01, 'the pickable fill is almost invisible');
  const [shown] = h.merged().items.values();
  assert.equal(
    shown.fill[3],
    0.06,
    'the merged shape carries the visible fill',
  );
  assert.equal(
    h.merged().spec.pickable,
    false,
    'merged shapes are never picked',
  );
  assert.equal(
    h.lines().spec.pickable,
    false,
    'merged outlines are never picked: a click on an edge goes to the zone under it',
  );
  const [line] = h.lines().items.values();
  assert.equal(line.mode, 'draped');
  assert.equal(line.widthPx, 1.5);
  assert.equal(line.style.color[3], 0.95);
  assert.equal(line.positions.length, ring.length, 'the exterior ring only');
  assert.equal(h.layer.getStats().count, 2);
});

test('clicking a zone publishes its card; empty space clears it', async () => {
  let pickResult = null;
  const h = harness(
    { getSnapshot: async () => [row] },
    { pick: () => pickResult },
  );
  await h.layer.update(h.viewer);
  assert.equal(h.clicks.destroyed, 0, 'click handler missing');
  assert.equal(h.owners.size, 0);

  pickResult = zonePick('drone-airspace:310:0');
  h.clicks.handler({ position: { x: 10, y: 10 } });
  const entries = h.overlay.entries.get('drone-airspace');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].id, 'drone-airspace-card:310');
  assert.equal(entries[0].title, 'Prohibited · P-56');
  assert.ok(entries[0].position, 'card must carry a world anchor');

  pickResult = { id: 'other-layer:aircraft-1' };
  h.clicks.handler({ position: { x: 10, y: 10 } });
  assert.equal(
    h.overlay.entries.get('drone-airspace')?.length,
    1,
    'sibling-layer picks must not clear the selection',
  );

  pickResult = null;
  h.clicks.handler({ position: { x: 10, y: 10 } });
  assert.equal(h.overlay.entries.get('drone-airspace')?.length ?? 0, 0);
});

test('a click on a mission label over the open zone card keeps it open and takes no zone beneath', async () => {
  let pickResult = null;
  let cardHitResult = null;
  const h = harness(
    { getSnapshot: async () => [row] },
    { pick: () => pickResult, cardHit: () => cardHitResult },
  );
  await h.layer.update(h.viewer);
  pickResult = zonePick('drone-airspace:310:0');
  h.clicks.handler({ position: { x: 10, y: 10 } });
  const [card] = h.overlay.entries.get('drone-airspace');

  // The open card and its zone lie under the label: the label on top is
  // its own click, so the card stays open.
  cardHitResult = { sourceId: 'drone-airspace', entryId: card.id };
  h.label.over = true;
  h.clicks.handler({ position: { x: 12, y: 12 } });
  assert.equal(h.overlay.entries.get('drone-airspace')?.[0]?.id, card.id);
  pickResult = null;
  cardHitResult = null;
  h.clicks.handler({ position: { x: 12, y: 12 } });
  assert.equal(
    h.overlay.entries.get('drone-airspace')?.[0]?.id,
    card.id,
    'a label over bare map is not empty space either',
  );

  // Off the label, the same click on bare map closes the card.
  h.label.over = false;
  h.clicks.handler({ position: { x: 12, y: 12 } });
  assert.equal(h.overlay.entries.get('drone-airspace')?.length ?? 0, 0);
  h.layer.destroy();
});

// Another layer's card or label painted over the area (a quake's card or
// magnitude label) is that layer's click: the area under it stands aside.
test("another layer's overlay on top keeps a click off the area", async () => {
  let pickResult = null;
  let foreignOnTop = false;
  const h = harness(
    { getSnapshot: async () => [row] },
    {
      pick: () => pickResult,
      // Unfiltered: the topmost entry of any source.
      // As the host does: drone-airspace cards are not interactive, so only
      // another layer's card painted on top is ever hit.
      cardHit: (_x, _y, options) =>
        foreignOnTop && !options?.sourceId
          ? { sourceId: 'earthquake-card', entryId: 'earthquake-card:ak1' }
          : null,
    },
  );
  await h.layer.update(h.viewer);
  pickResult = zonePick('drone-airspace:310:0');
  foreignOnTop = true;
  h.clicks.handler({ position: { x: 10, y: 10 } });
  assert.equal(h.overlay.entries.get('drone-airspace')?.length ?? 0, 0);
  // With nothing painted over it, the same click selects the area.
  foreignOnTop = false;
  h.clicks.handler({ position: { x: 10, y: 10 } });
  assert.equal(
    h.overlay.entries.get('drone-airspace')[0].id,
    'drone-airspace-card:310',
  );
  // An overlay on top covers the selected area's card.
  foreignOnTop = true;
  h.clicks.handler({ position: { x: 10, y: 10 } });
  assert.equal(
    h.overlay.entries.get('drone-airspace')[0].id,
    'drone-airspace-card:310',
  );
  pickResult = null;
  h.clicks.handler({ position: { x: 10, y: 10 } });
  assert.equal(
    h.overlay.entries.get('drone-airspace')[0].id,
    'drone-airspace-card:310',
    'the foreground overlay preserves selection over bare map too',
  );
});

test('late refresh cannot publish after disable or destroy', async () => {
  for (const action of ['disable', 'destroy']) {
    let resolve, signal;
    const h = harness({
      getSnapshot(options) {
        signal = options.signal;
        return new Promise((done) => {
          resolve = done;
        });
      },
    });
    const pending = h.layer.update(h.viewer);
    h.layer[action](h.viewer);
    assert.equal(signal.aborted, true);
    if (action === 'disable') h.layer.enable(h.viewer);
    resolve([row]);
    assert.equal(await pending, false);
    assert.equal(h.layer.getStats().count, 0);
    h.layer.destroy(h.viewer);
  }
});

test('the row legend names the two tiers, counts them, and says no drawing is not clear', async () => {
  const h = harness({
    getSnapshot: async () => [
      {
        ...row,
        stableId: 'official:1',
        typeCode: 'C',
        type: 'Official restriction',
      },
      {
        ...row,
        stableId: 'ourairports:LLBG',
        typeCode: 'U',
        type: 'Unconfirmed zone',
      },
      {
        ...row,
        stableId: 'ourairports:LLHA',
        typeCode: 'U',
        type: 'Unconfirmed zone',
      },
    ],
  });
  await h.layer.update(h.viewer);
  const legend = h.layer.getRowControls().legend;
  assert.equal(legend[0].label, 'Official restriction (AIP Israel, CAA)');
  assert.equal(legend[1].label, 'Unconfirmed zone');
  assert.equal(legend[0].count, 1);
  assert.equal(legend[1].count, 2);
  assert.match(legend[0].blurb, /not the same as clear/);
  assert.match(legend[0].blurb, /Informational only/);
});

test('a stale snapshot reads STALE, dated by its own fetch, and a fresh one clears it', async () => {
  const fetchedAt = Date.now() - 3 * 60 * 60 * 1000;
  let snapshot = { rows: [row], stale: true, fetchedAt };
  const h = harness({
    getSnapshot: async () => snapshot.rows,
    getSnapshotDetail: async () => snapshot,
  });
  await h.layer.update(h.viewer);
  assert.equal(h.layer.getStats().stale, true);
  assert.equal(h.layer.getStats().lastUpdate, fetchedAt);
  assert.equal(layerFeedState(h.layer.getStats()), 'stale');
  snapshot = { rows: [row], stale: false, fetchedAt: Date.now() };
  await h.layer.update(h.viewer);
  assert.equal(h.layer.getStats().stale, false);
  assert.ok(h.layer.getStats().lastUpdate > fetchedAt);
  assert.equal(layerFeedState(h.layer.getStats()), 'nominal');
});

test('a failed refresh after a stale snapshot reads as the failure, not stale', async () => {
  let fail = false;
  const h = harness({
    getSnapshot: async () => [row],
    getSnapshotDetail: async () => {
      if (fail) throw new Error('Drone zones HTTP 502');
      return { rows: [row], stale: true, fetchedAt: Date.now() - 60_000 };
    },
  });
  await h.layer.update(h.viewer);
  assert.equal(layerFeedState(h.layer.getStats()), 'stale');
  fail = true;
  await h.layer.update(h.viewer);
  assert.equal(h.layer.getStats().stale, false);
  assert.equal(h.layer.getStats().error, 'Drone zones HTTP 502');
  assert.equal(layerFeedState(h.layer.getStats()), 'degraded');
});

test('a boundary change alone redraws the zone; identical geometry does not', async () => {
  const moved = ring.map(([lon, lat]) => [lon + 0.5, lat]);
  let rows = [row];
  const h = harness({ getSnapshot: async () => rows });
  await h.layer.update(h.viewer);
  const [first] = h.lines().items.values();
  rows = [{ ...row, polygons: [[ring.map((point) => [...point])]] }];
  await h.layer.update(h.viewer);
  assert.equal([...h.lines().items.values()][0], first, 'same geometry kept');
  rows = [{ ...row, polygons: [[moved]] }];
  await h.layer.update(h.viewer);
  const [redrawn] = h.lines().items.values();
  assert.notEqual(redrawn, first, 'moved boundary must redraw');
  assert.notDeepEqual(redrawn.positions, first.positions);
  assert.ok(h.layer.getAnalystRecords()[0].lon > -76.6);
});

test('legend chips hide and show a category and tell the panel to refresh', async () => {
  const h = harness({
    getSnapshot: async () => [
      { ...row, stableId: 'a', typeCode: 'U', category: 'airport' },
      { ...row, stableId: 'b', typeCode: 'U', category: 'control' },
    ],
  });
  await h.layer.update(h.viewer);
  let refreshes = 0;
  h.layer.setRowControlsListener(() => (refreshes += 1));
  const chip = (id) => h.layer.getRowControls().chips.find((c) => c.id === id);
  assert.equal(chip('airport').active, true);
  chip('airport').onClick();
  assert.equal(chip('airport').active, false);
  assert.deepEqual([...h.fills().items.keys()], ['drone-airspace:b:0']);
  assert.deepEqual(
    [...h.lines().items.keys()],
    ['drone-airspace:merged:orange:0'],
  );
  assert.equal(refreshes, 1);
  chip('airport').onClick();
  assert.equal(h.fills().items.size, 2);
});

test('a chip count line names every category', async () => {
  const h = harness({
    getSnapshot: async () => [{ ...row, category: 'restricted' }],
  });
  await h.layer.update(h.viewer);
  const { info, chips } = h.layer.getRowControls();
  assert.equal(chips.length, 4);
  assert.match(info, /Restricted or prohibited areas 1/);
});

test('a grey no-data fill is drawn with the layer, hidden with it, and never picked as a zone', async () => {
  const h = harness({ getSnapshot: async () => [row] });
  await h.layer.update(h.viewer);
  const noData = [...h.draw.sets.values()].find((r) =>
    r.spec.id.endsWith(':nodata'),
  );
  assert.ok(noData, 'a no-data draw set exists');
  assert.equal(noData.show, true);
  assert.equal(noData.items.size, 1);
  const item = [...noData.items.values()][0];
  assert.equal(item.geometry.rings.length >= 2, true, 'region with a hole');
  assert.ok(item.fill[3] <= 0.5, 'light fill');
  assert.equal(
    noData.spec.pickable,
    false,
    'the grey fill never takes a click from a zone at sea or over the border',
  );
  h.layer.disable();
  assert.equal(noData.show, false);
  const legend = h.layer.getRowControls().legend.map((l) => l.label);
  const outside = legend.at(-1);
  assert.doesNotMatch(outside, /No zone data \(outside/);
  assert.match(outside, /Outside Israel, Gaza and the West Bank/);
  assert.match(
    outside,
    /An area with nothing drawn has no zone data, which is not clear/,
  );
});

const squareRing = (lon, lat, size = 0.02) => [
  [lon, lat],
  [lon + size, lat],
  [lon + size, lat + size],
  [lon, lat + size],
  [lon, lat],
];

test('overlapping zones of one tier draw as one outline, red and orange stay apart', async () => {
  const h = harness({
    getSnapshot: async () => [
      {
        ...row,
        stableId: 'a',
        typeCode: 'U',
        category: 'control',
        polygons: [[squareRing(34, 31)]],
      },
      {
        ...row,
        stableId: 'b',
        typeCode: 'U',
        category: 'other',
        polygons: [[squareRing(34.01, 31)]],
      },
      {
        ...row,
        stableId: 'r',
        typeCode: 'C',
        category: 'restricted',
        polygons: [[squareRing(35, 32)]],
      },
    ],
  });
  await h.layer.update(h.viewer);
  assert.deepEqual(
    [...h.lines().items.keys()].sort(),
    ['drone-airspace:merged:orange:0', 'drone-airspace:merged:red:0'],
    'one orange outline for the two overlapping zones, one red',
  );
  assert.equal(h.fills().items.size, 3, 'every zone stays pickable on its own');
});

test('airport rings are hidden when zoomed far out and come back when zoomed in', async () => {
  const camera = fakeCameraPort({ pose: { height: 600_000 } });
  const h = harness(
    {
      getSnapshot: async () => [
        {
          ...row,
          stableId: 'ap',
          category: 'airport',
          polygons: [[squareRing(34.8, 32)]],
        },
        {
          ...row,
          stableId: 'ctl',
          category: 'control',
          polygons: [[squareRing(35, 31)]],
        },
      ],
    },
    { camera },
  );
  await h.layer.update(h.viewer);
  assert.deepEqual(
    [...h.fills().items.keys()],
    ['drone-airspace:ctl:0'],
    'far out: no airport',
  );
  camera.setPose({ height: 100_000 });
  camera.emit('moveEnd');
  assert.equal(h.fills().items.size, 2, 'zoomed in: airport drawn');
  camera.setPose({ height: 700_000 });
  camera.emit('moveEnd');
  assert.equal(h.fills().items.size, 1, 'zoomed out again: hidden again');
});

test('with no camera the airport rings are drawn (never hide data by accident)', async () => {
  const h = harness({
    getSnapshot: async () => [
      {
        ...row,
        stableId: 'ap',
        category: 'airport',
        polygons: [[squareRing(34.8, 32)]],
      },
    ],
  });
  await h.layer.update(h.viewer);
  assert.equal(h.fills().items.size, 1);
});

test('a zone hidden by zoom is also dropped from the click card list', async () => {
  const camera = fakeCameraPort({ pose: { height: 600_000 } });
  const h = harness(
    {
      getSnapshot: async () => [
        {
          ...row,
          stableId: 'ap',
          category: 'airport',
          polygons: [[squareRing(34.8, 32)]],
        },
      ],
    },
    { camera },
  );
  await h.layer.update(h.viewer);
  assert.equal(h.fills().items.size, 0);
  assert.equal(
    h.layer.getAnalystRecords().length,
    1,
    'analyst records still know every zone',
  );
});

test('Gaza has no hand-drawn outline: only sourced zones are shown there', async () => {
  const h = harness({ getSnapshot: async () => [] });
  assert.equal(liveSet(h.draw, ':gaza'), undefined);
  assert.ok(
    !h.layer
      .getRowControls()
      .legend.some((entry) => /Gaza Strip/.test(entry.label)),
  );
});
