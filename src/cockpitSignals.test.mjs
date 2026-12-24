// The Cockpit signal rows over happy-dom, with the real view.
import './testSupport/registerDom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPinia } from 'pinia';
import { createApp, nextTick } from 'vue';
import {
  dropCockpitSignal,
  publishCockpitSignals,
  pushCockpitSignal,
} from './ui/cockpitSignals.js';
import { useCockpitStore } from './ui/stores/cockpit.js';
import CockpitBriefing from './ui/views/panels/CockpitBriefing.vue';

function fixture(t) {
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement('div'));
  const pinia = createPinia();
  const app = createApp(CockpitBriefing).use(pinia);
  app.mount(host);
  t.after(() => app.unmount());
  const store = useCockpitStore(pinia);
  // The signal presenters need only this much of the controller.
  const owner = {
    signalItems: [],
    signalSignatures: new Map(),
    publishSignals: (rows) => store.publishSignals(rows),
    publishCockpitSignals,
    scheduleContextLayout() {},
  };
  const list = document.getElementById('cockpit-signal-list');
  const titles = () =>
    [...list.querySelectorAll('strong')].map((node) => node.textContent);
  return { owner, list, titles };
}
const push = async (owner, ...args) => {
  pushCockpitSignal.call(owner, ...args);
  await nextTick();
};

test('a row shows its tone, time, title and detail, and no button', async (t) => {
  const { owner, list } = fixture(t);
  owner.signalItems = [
    {
      key: 'status',
      tone: 'warning',
      title: 'POSITION STALE',
      detail: 'LAST FIX 40 S AGO',
      timestamp: 1_700_000_000_000,
    },
  ];
  publishCockpitSignals.call(owner);
  await nextTick();
  const [row] = list.children;
  assert.equal(row.className, 'warning');
  assert.equal(row.querySelector('time').textContent, '22:13:20Z');
  assert.equal(row.querySelector('strong').textContent, 'POSITION STALE');
  assert.equal(row.querySelector('span').textContent, 'LAST FIX 40 S AGO');
  assert.equal(list.querySelector('button'), null);
});

test('the newest row leads, a repeat adds nothing, and the list stays five long', async (t) => {
  const { owner, titles } = fixture(t);
  for (const n of [1, 2, 3, 4, 5, 6]) await push(owner, `k${n}`, 'x', `T${n}`, 'd');
  assert.deepEqual(titles(), ['T6', 'T5', 'T4', 'T3', 'T2']);
  await push(owner, 'k3', 'x', 'T3', 'd');
  assert.deepEqual(titles(), ['T6', 'T5', 'T4', 'T3', 'T2']);
});

test('an in-place row changes where it stands; other keys log a new row', async (t) => {
  const { owner, titles } = fixture(t);
  await push(owner, 'eta', 'x', 'ETA 5', 'd', { inPlace: true });
  await push(owner, 'route', 'x', 'ROUTE', 'd');
  await push(owner, 'eta', 'x', 'ETA 4', 'd', { inPlace: true });
  assert.deepEqual(titles(), ['ROUTE', 'ETA 4']);
  await push(owner, 'route', 'x', 'ROUTE 2', 'd');
  assert.deepEqual(titles(), ['ROUTE 2', 'ROUTE', 'ETA 4']);
});

test('a dropped row leaves, and may be logged again', async (t) => {
  const { owner, titles } = fixture(t);
  await push(owner, 'a', 'x', 'A', 'd');
  dropCockpitSignal.call(owner, 'a');
  await nextTick();
  assert.deepEqual(titles(), []);
  await push(owner, 'a', 'x', 'A', 'd');
  assert.deepEqual(titles(), ['A']);
});

test('repeats of one key are numbered so each keeps its own row', async (t) => {
  const { owner, list } = fixture(t);
  await push(owner, 'a', 'x', 'A', '1');
  await push(owner, 'a', 'x', 'A', '2');
  assert.deepEqual(
    [...list.children].map((row) => row.dataset.signalKey),
    ['a', 'a#1'],
  );
});
