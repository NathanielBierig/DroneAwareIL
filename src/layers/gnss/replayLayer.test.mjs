import assert from 'node:assert/strict';
import test from 'node:test';
import { REGION_BBOX, regionCenter } from '../../config/region.js';
import { gridDisk } from 'h3-js';
import { fakeCameraPort } from '../../testSupport/fakeCameraPort.mjs';
import { bindFakeDraw } from '../../testSupport/fakeDrawPort.mjs';
import { createGnssIntegrityLayer, gnssCellKey } from './index.js';
import { bindReplayCardNote } from '../../ui/replayBanner.js';
import { replayPackGrid, smallReplayCellIds } from './replay.js';

const anchor = { latitude: 32, longitude: 35 };
const centre = regionCenter();
const ids = smallReplayCellIds();
const busy = gnssCellKey(centre.lat, centre.lon, 5);
const [quiet] = ids.filter((id) => id !== busy);
const at = (id, ...counts) => [ids.indexOf(id), ...counts];
const packOf = (day, hours) => ({ ...replayPackGrid(), day, hours });

const DAYS = [
  { day: '2025-06-13', label: '13 Jun 2025', kind: 'comparison' },
  {
    day: '2023-10-16',
    label: '16 Oct 2023',
    kind: 'report',
    source: { name: 'OPSGROUP', url: 'https://ops.group/' },
  },
];

const PACKS = {
  '2025-06-13': packOf('2025-06-13', {
    7: [
      at(busy, 12, 6, 0), // flagged this hour
      at(quiet, 20, 0), // seen, nothing flagged
    ],
    9: [],
  }),
  '2023-10-16': packOf('2023-10-16', { 11: [at(busy, 10, 1)] }),
};

function aircraftAt(lat, lon, n, bad = 0) {
  return Array.from({ length: n }, (_, i) => ({
    hex: `${lat}-${lon}-${i}`,
    lat,
    lon,
    nic: i < bad ? 0 : 8,
    nacp: i < bad ? 0 : 9,
    gpsLost: false,
    degraded: i < bad,
  }));
}

function setup({ replay = true, loadPack, loadRecent, rows = aircraftAt(32, 35, 6), camera } = {}) {
  const viewer = {};
  const { draw, unbind } = bindFakeDraw(
    viewer,
    camera ? { camera: { ...fakeCameraPort().port, ...camera } } : {},
  );
  let calls = 0;
  const layer = createGnssIntegrityLayer({
    source: {
      getSnapshot: async () => {
        calls += 1;
        return { rows, ageMs: 0, stale: false };
      },
    },
    viewAnchor: () => anchor,
    coverageBbox: REGION_BBOX,
    ...(replay
      ? {
          replay: {
            days: DAYS,
            loadPack: loadPack ?? (async (day) => PACKS[day]),
            ...(loadRecent ? { loadRecent } : {}),
          },
        }
      : {}),
  });
  layer.init(viewer);
  layer.enable();
  const items = () => new Map([...draw.sets.values()][0].items);
  return {
    layer,
    items,
    calls: () => calls,
    end() {
      layer.disable();
      unbind();
    },
  };
}

test('without a replay option the row has no replay controls', async () => {
  const { layer, end } = setup({ replay: false });
  await layer.update({});
  const controls = layer.getRowControls();
  assert.equal(controls.segmented, undefined);
  assert.equal(controls.slider, undefined);
  assert.equal(layer.getReplayState(), null);
  end();
});

test('with a replay option the key row offers Live and each recorded day', () => {
  const { layer, end } = setup();
  const { segmented, slider } = layer.getRowControls();
  assert.deepEqual(
    segmented.options.map((o) => o.label),
    ['Live', '13 Jun 2025', '16 Oct 2023'],
  );
  assert.equal(segmented.options[0].active, true);
  assert.equal(slider, undefined, 'no hour slider while live');
  end();
});

test('choosing a day pauses live, draws that hour and says recorded, not live', async () => {
  const { layer, items, calls, end } = setup();
  await layer.update({});
  assert.equal(calls(), 1);
  await layer.setReplay({ day: '2025-06-13', hour: 7 });
  assert.deepEqual(layer.getReplayState(), { day: '2025-06-13', hour: 7 });
  const before = calls();
  await layer.update({});
  assert.equal(calls(), before, 'the live feed is not asked while replaying');
  const drawn = items();
  assert.equal(drawn.size, 2, 'only hexes with data');
  assert.ok(drawn.get(`${layer.id}:${busy}`).fill, 'a flagged hex is filled');
  assert.equal(drawn.get(`${layer.id}:${quiet}`).fill, null, 'normal is a hairline');
  assert.match(layer.getRowControls().info, /Recorded data, not live/);
  end();
});

test('a replayed hour with no hex draws nothing and says so, never clear', async () => {
  const { layer, items, end } = setup();
  await layer.setReplay({ day: '2025-06-13', hour: 9 });
  assert.equal(items().size, 0);
  const { info } = layer.getRowControls();
  assert.match(info, /Empty: not enough aircraft\. Not the same as clear\./);
  assert.match(info, /0 of \d+ hexes have enough aircraft/);
  assert.match(info, /This hour: no hex had enough aircraft to read/);
  end();
});

test('back to live restores the live cells and asks the feed again', async () => {
  const { layer, items, calls, end } = setup();
  await layer.update({});
  const liveBusy = items().get(`${layer.id}:${gnssCellKey(32, 35)}`);
  assert.ok(liveBusy);
  await layer.setReplay({ day: '2025-06-13', hour: 7 });
  await layer.clearReplay();
  assert.equal(layer.getReplayState(), null);
  assert.ok(calls() >= 1);
  assert.doesNotMatch(layer.getRowControls().info, /Recorded data/);
  assert.equal(layer.getRowControls().slider, undefined);
  assert.ok(items().get(`${layer.id}:${gnssCellKey(32, 35)}`));
  end();
});

test('a replay never touches the live timestamp or counts as live data', async () => {
  const { layer, end } = setup();
  await layer.update({});
  const live = layer.getStats().lastUpdate;
  await layer.setReplay({ day: '2025-06-13', hour: 7 });
  const stats = layer.getStats();
  assert.equal(stats.lastUpdate, live);
  assert.deepEqual(stats.replay, { day: '2025-06-13', hour: 7 });
  await layer.clearReplay();
  assert.equal(layer.getStats().replay, null);
  end();
});

test('the hour slider appears in replay and moves the hour through params', async () => {
  const { layer, items, end } = setup();
  await layer.setReplay({ day: '2025-06-13', hour: 7 });
  const { slider } = layer.getRowControls();
  assert.equal(slider.id, 'replay-hour');
  assert.equal(slider.min, 0);
  assert.equal(slider.max, 23);
  assert.equal(slider.value, 7);
  assert.match(slider.valueText, /07:00 UTC/);
  assert.equal(slider.ticks.length >= 4, true);
  assert.match(slider.track, /linear-gradient/);
  assert.deepEqual(slider.params(9), { replayHour: 9 });
  assert.equal(layer.setParams(slider.params(9)), true);
  assert.deepEqual(layer.getReplayState(), { day: '2025-06-13', hour: 9 });
  assert.equal(items().size, 0, 'the empty hour is on screen');
  end();
});

test('setParams switches day, ignores bad input and can go back to live', async () => {
  const { layer, end } = setup();
  assert.equal(layer.setParams({ replayDay: '2023-10-16', replayHour: 11 }), true);
  await layer.whenReplayIdle();
  assert.deepEqual(layer.getReplayState(), { day: '2023-10-16', hour: 11 });
  assert.equal(layer.setParams({ replayDay: '1999-01-01' }), false);
  assert.equal(layer.setParams({ replayHour: 99 }), false);
  assert.equal(layer.setParams({ replayHour: 1.5 }), false);
  assert.deepEqual(layer.getReplayState(), { day: '2023-10-16', hour: 11 });
  assert.equal(layer.setParams({ replayDay: null }), true);
  await layer.whenReplayIdle();
  assert.equal(layer.getReplayState(), null);
  end();
});

test('picking a day starts at the hour with the most observed hexes', async () => {
  const { layer, end } = setup();
  const options = layer.getRowControls().segmented.options;
  options[1].onClick();
  await layer.whenReplayIdle();
  assert.equal(layer.getReplayState().day, '2025-06-13');
  assert.equal(layer.getReplayState().hour, 7);
  options[0].onClick();
  await layer.whenReplayIdle();
  assert.equal(layer.getReplayState(), null);
  end();
});

test('a pack that fails to load leaves the layer live and says so', async () => {
  const { layer, end } = setup({
    loadPack: async () => {
      throw new Error('boom');
    },
  });
  const ok = await layer.setReplay({ day: '2025-06-13', hour: 7 });
  assert.equal(ok, false);
  assert.equal(layer.getReplayState(), null);
  assert.match(layer.getRowControls().info, /could not be loaded/i);
  end();
});

test('a bad pack is treated as no data, never as clear', async () => {
  const { layer, items, end } = setup({ loadPack: async () => ({ hours: null }) });
  const ok = await layer.setReplay({ day: '2025-06-13', hour: 7 });
  assert.equal(ok, false);
  assert.equal(layer.getReplayState(), null);
  assert.ok(items().size >= 0);
  end();
});

test('turning the layer off ends a replay, and listeners hear both changes', async () => {
  const { layer, end } = setup();
  const heard = [];
  const off = layer.onReplayChange((state) => heard.push(state));
  await layer.setReplay({ day: '2025-06-13', hour: 7 });
  layer.disable();
  assert.equal(layer.getReplayState(), null);
  assert.deepEqual(heard, [{ day: '2025-06-13', hour: 7 }, null]);
  off();
  end();
});

test('the conditions card note follows the layer: on in a replay started from params, off when live or switched off', async () => {
  const { layer, end } = setup();
  const note = { hidden: false };
  bindReplayCardNote(layer, note);
  assert.equal(note.hidden, true);
  layer.setParams({ replayDay: '2025-06-13', replayHour: 7 });
  await layer.whenReplayIdle();
  assert.equal(note.hidden, false);
  await layer.clearReplay();
  assert.equal(note.hidden, true);
  await layer.setReplay({ day: '2023-10-16' });
  assert.equal(note.hidden, false);
  end();
  assert.equal(note.hidden, true);
});

test('the strip greys hours with fewer than 10 observed hexes and states the day share', async () => {
  const { layer, end } = setup();
  await layer.setReplay({ day: '2025-06-13', hour: 7 });
  const info = layer.getRowControls().info;
  // Pooled over the day: 1 flagged of 2 hex-hours = 50%.
  assert.match(info, /50% of hexes with enough aircraft showed indicators/);
  assert.match(info, /This hour: 1 of 2 hexes/);
  assert.match(layer.getRowControls().infoTitle, /fewer than 10/);
  end();
});

test('an earlier Israel day replays its held hours and says which are missing', async () => {
  let held = { '2026-12-13': { ...replayPackGrid(), day: '2026-12-13', hours: { 9: [at(busy, 12, 6, 0)] } } };
  const { layer, end } = setup({ loadRecent: async () => ({ days: held }) });
  await layer.update({});
  assert.equal(await layer.setReplay({ day: '2026-12-12' }), false);
  assert.equal(await layer.setReplay({ day: '2026-12-13' }), true);
  // Opens on a recorded hour, in Israel time.
  assert.deepEqual(layer.getReplayState(), {
    day: '2026-12-13',
    hour: 9,
    local: true,
    recorded: [9],
    total: 24,
  });
  let controls = layer.getRowControls();
  assert.equal(controls.slider.valueText, '09:00 Israel time');
  assert.match(controls.info, /Only 09:00–10:00 is recorded/);
  layer.setParams({ replayHour: 3 });
  controls = layer.getRowControls();
  assert.match(controls.info, /No record for this hour\. Not the same as clear\./);
  // The day is read afresh: once its hours are gone it is gone.
  await layer.clearReplay();
  held = {};
  assert.equal(await layer.setReplay({ day: '2026-12-13' }), false);
  end();
});

test('clicking an event on a replayed day sets its busiest hour', async () => {
  const near = gridDisk(busy, 3).filter((id) => ids.includes(id));
  const rows = near.map((id) => at(id, 8, 5, 0));
  const flown = [];
  const { layer, end } = setup({
    loadPack: async () => packOf('2025-06-13', { 7: rows, 15: [at(busy, 9, 5, 8)] }),
    camera: { flyTo: (to) => flown.push(to) },
  });
  await layer.setReplay({ day: '2025-06-13', hour: 15 });
  const [item] = layer.getRowControls().list.items;
  assert.equal(item.lead, '07:00 to 08:00 UTC');
  assert.equal(layer.setParams(item.params), true);
  assert.equal(layer.getReplayState().hour, 7);
  assert.equal(flown.length, 1);
  end();
});
