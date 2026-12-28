import '../testSupport/registerDom.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { setLocale } from '../i18n/index.js';
import { bindReplayMenu, replayMenuOptions } from './replayMenu.js';

const DAYS = [
  { day: '2025-06-13', label: '13 Jun 2025', kind: 'report', source: { name: 'x' } },
  { day: '2023-09-18', label: '18 Sep 2023', kind: 'comparison' },
];

function fakeLayer({ failDay = null } = {}) {
  const listeners = new Set();
  let state = null;
  const emit = () => listeners.forEach((fn) => fn(state));
  return {
    calls: [],
    getReplayState: () => state,
    onReplayChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async setReplay({ day }) {
      this.calls.push(['set', day]);
      if (day === failDay) return false;
      state = { day, hour: 0 };
      emit();
      return true;
    },
    async clearReplay() {
      this.calls.push(['clear']);
      state = null;
      emit();
      return true;
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const fresh = () => document.body.replaceChildren();
const options = () =>
  [...document.querySelectorAll('.side-replay-option')].map((b) => [
    b.textContent,
    b.getAttribute('aria-pressed'),
  ]);

test('the side menu offers Live, then every recorded day, with Live chosen at first', () => {
  assert.deepEqual(
    replayMenuOptions(DAYS, null).map((o) => [o.label, o.active]),
    [
      ['Live', true],
      ['13 Jun 2025', false],
      ['18 Sep 2023', false],
    ],
  );
  fresh();
  bindReplayMenu({ layer: fakeLayer(), days: DAYS, document });
  const button = document.getElementById('side-replay-button');
  assert.equal(button.getAttribute('aria-label'), 'Replay a recorded day');
  assert.equal(document.getElementById('side-replay-menu').hidden, true);
  button.click();
  assert.equal(document.getElementById('side-replay-menu').hidden, false);
  assert.equal(
    document.querySelector('.side-replay-heading').textContent,
    'Replay a recorded day',
  );
  assert.deepEqual(options(), [
    ['Live', 'true'],
    ['13 Jun 2025', 'false'],
    ['18 Sep 2023', 'false'],
  ]);
});

test('picking a day turns the layer on first, replays it and closes the menu', async () => {
  fresh();
  const layer = fakeLayer();
  const order = [];
  bindReplayMenu({
    layer,
    days: DAYS,
    document,
    ensureLayerOn: async () => order.push('on'),
  });
  document.getElementById('side-replay-button').click();
  document.querySelector('[data-day="2023-09-18"]').click();
  await settle();
  assert.deepEqual(order, ['on']);
  assert.deepEqual(layer.calls, [['set', '2023-09-18']]);
  assert.equal(document.getElementById('side-replay-menu').hidden, true);
  assert.ok(document.getElementById('side-replay-button').classList.contains('is-replaying'));
  assert.deepEqual(options()[2], ['18 Sep 2023', 'true']);
});

test('Live goes back to live data; the menu follows changes made in the layer row', async () => {
  fresh();
  const layer = fakeLayer();
  bindReplayMenu({ layer, days: DAYS, document });
  await layer.setReplay({ day: '2025-06-13' });
  assert.deepEqual(options()[1], ['13 Jun 2025', 'true']);
  document.querySelector('[data-day="live"]').click();
  await settle();
  assert.deepEqual(layer.calls.at(-1), ['clear']);
  assert.deepEqual(options()[0], ['Live', 'true']);
  assert.equal(
    document.getElementById('side-replay-button').classList.contains('is-replaying'),
    false,
  );
});

test('a day that fails to load says so and keeps the menu open', async () => {
  fresh();
  bindReplayMenu({ layer: fakeLayer({ failDay: '2025-06-13' }), days: DAYS, document });
  document.getElementById('side-replay-button').click();
  document.querySelector('[data-day="2025-06-13"]').click();
  await settle();
  assert.equal(
    document.querySelector('.side-replay-status').textContent,
    'The recorded day could not be loaded. Live data is shown.',
  );
  assert.equal(document.getElementById('side-replay-menu').hidden, false);
});

test('no recorded days or no layer: no button', () => {
  fresh();
  bindReplayMenu({ layer: fakeLayer(), days: [], document });
  bindReplayMenu({ layer: null, days: DAYS, document });
  assert.equal(document.getElementById('side-replay-button'), null);
});

test('Escape closes the menu and the unbind removes it', () => {
  fresh();
  const stop = bindReplayMenu({ layer: fakeLayer(), days: DAYS, document });
  document.getElementById('side-replay-button').click();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(document.getElementById('side-replay-menu').hidden, true);
  stop();
  assert.equal(document.getElementById('side-replay-button'), null);
});

test('the page carries a replay class only while a recorded day is on screen', async () => {
  // UX review 2026-12-13: the bottom time bar is hidden outside a replay.
  fresh();
  const layer = fakeLayer();
  bindReplayMenu({ layer, days: DAYS, document });
  assert.equal(document.body.classList.contains('gnss-replaying'), false);
  await layer.setReplay({ day: '2025-06-13' });
  assert.equal(document.body.classList.contains('gnss-replaying'), true);
  document.querySelector('[data-day="live"]').click();
  await settle();
  assert.equal(document.body.classList.contains('gnss-replaying'), false);
  const css = readFileSync(new URL('./styles/layers.css', import.meta.url), 'utf8');
  assert.match(css, /body:not\(\.gnss-replaying\) #world-timeline \{\s*display: none !important;/);
});

const NOW = () => Date.parse('2026-12-14T06:00:00Z'); // 8 a.m. in Israel
const HELD = { days: { '2026-12-13': { hours: { 9: [['x', 6, 1]], 10: [['x', 6, 0]] } } } };
const texts = () => options().map(([text]) => text);
const gapText = () =>
  document.querySelector('.side-replay-gap').textContent.replace(/[\u2066-\u2069]/g, '');

test('yesterday sits next to Live and says what is recorded', async () => {
  fresh();
  const layer = fakeLayer();
  bindReplayMenu({ layer, days: DAYS, document, now: NOW, loadRecent: async () => HELD });
  // Before the server is asked, a pick claims nothing about its record.
  assert.deepEqual(texts().slice(0, 5), [
    'Live',
    'Yesterday · Dec 13',
    '2 days ago · Dec 12',
    '3 days ago · Dec 11',
    '13 Jun 2025',
  ]);
  document.getElementById('side-replay-button').click();
  await settle();
  assert.deepEqual(
    texts().slice(1, 3).map((text) => text.replace(/[\u2066-\u2069]/g, '')),
    ['Yesterday · Dec 13 · 2 of 24 hours (09:00–11:00)', '13 Jun 2025'],
    'days with no record are no choices',
  );
  assert.equal(
    gapText(),
    'No record for Dec 12, Dec 11. No record does not mean it was clear.',
  );
  document.querySelector('[data-day="recent-1"]').click();
  await settle();
  assert.deepEqual(layer.calls, [['set', '2026-12-13']]);
});

test('a day with no record says so, never clear, and leaves the map alone', async () => {
  fresh();
  const layer = fakeLayer();
  const loadRecent = async () => ({ days: {} });
  bindReplayMenu({ layer, days: DAYS, document, now: NOW, loadRecent });
  document.getElementById('side-replay-button').click();
  // Picked before the server has answered.
  document.querySelector('[data-day="recent-1"]').click();
  await settle();
  assert.deepEqual(texts(), ['Live', '13 Jun 2025', '18 Sep 2023']);
  assert.match(gapText(), /^No record for Dec 13, Dec 12, Dec 11\. .*not mean it was clear\.$/);
  assert.match(
    document.querySelector('.side-replay-status').textContent,
    /^No record for Dec 13\. .*does not mean it was clear\.$/,
  );
  assert.deepEqual(layer.calls, []);
});

test('an unreachable server is not reported as an empty day', async () => {
  fresh();
  const layer = fakeLayer();
  const loadRecent = async () => {
    throw new Error('offline');
  };
  bindReplayMenu({ layer, days: DAYS, document, now: NOW, loadRecent });
  document.getElementById('side-replay-button').click();
  document.querySelector('[data-day="recent-1"]').click();
  await settle();
  assert.equal(
    document.querySelector('.side-replay-status').textContent,
    'The recorded days could not be read. Try again.',
  );
  assert.equal(document.querySelector('.side-replay-gap').hidden, true);
  assert.equal(texts()[1], 'Yesterday · Dec 13');
});

test('the button carries a History label for the phone bar and follows a language switch (issue 64)', (t) => {
  fresh();
  t.after(() => setLocale('en'));
  const unbind = bindReplayMenu({ layer: fakeLayer(), days: DAYS, document });
  const button = document.getElementById('side-replay-button');
  const label = button.querySelector('.side-bar-label');
  assert.equal(label.textContent, 'History');
  assert.equal(label.getAttribute('aria-hidden'), 'true');
  setLocale('he');
  assert.equal(label.textContent, 'היסטוריה');
  assert.equal(button.getAttribute('aria-label'), 'הפעלה חוזרת של יום מוקלט');
  unbind();
  setLocale('en');
  // Unbound, it no longer listens.
  assert.equal(label.textContent, 'היסטוריה');
});

test('Hebrew: featured days use the same Hebrew date format as recent days (issue 66)', () => {
  setLocale('he');
  try {
    const [, featured] = replayMenuOptions(DAYS, null);
    assert.doesNotMatch(featured.label, /Jun/);
    assert.match(featured.label, /^13 ביוני 2025$/);
  } finally {
    setLocale('en');
  }
});

// An open dialog takes Escape first (issue 91).
test('Escape with a dialog open leaves the replay menu and the press alone', () => {
  fresh();
  const stop = bindReplayMenu({ layer: fakeLayer(), days: DAYS, document });
  document.getElementById('side-replay-button').click();
  const dialog = document.createElement('dialog');
  dialog.setAttribute('open', '');
  document.body.append(dialog);
  const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
  document.dispatchEvent(event);
  assert.equal(event.defaultPrevented, false);
  assert.equal(document.getElementById('side-replay-menu').hidden, false);
  stop();
});
