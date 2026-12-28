import '../testSupport/registerDom.mjs';
import assert from 'node:assert/strict';
import { GNSS_LIVE_WINDOW_MS } from '../layers/gnss/records.js';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setLocale } from '../i18n/index.js';
import { droneAirspaceAccent } from '../layers/droneAirspace/cards.js';
import { GNSS_VIOLET } from '../layers/gnss/look.js';
import { BRIEF_AT_EVENT } from '../regionSidebar/briefAt.js';
import { VERDICTS, bindHelpPanel } from './helpPanel.js';
import {
  INTRO_OPEN_CLASS,
  INTRO_SEEN_KEY,
  bindIntroCard,
  renderIntroCard,
} from './introCard.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const card = () => document.querySelector('.intro-card');
const escape = () =>
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

let stop = () => {};
function fresh({ keep = false } = {}) {
  stop();
  document.body.replaceChildren();
  document.body.className = '';
  if (!keep) localStorage.clear();
}
const open = (options) => (stop = bindIntroCard(options));

test('a new visitor sees the card, with the focus on Got it', () => {
  fresh();
  open();
  assert.equal(card().getAttribute('role'), 'dialog');
  assert.equal(
    document.getElementById(card().getAttribute('aria-labelledby')).textContent,
    'DroneAwareIL',
  );
  assert.equal(card().getAttribute('aria-modal'), null);
  assert.equal(document.activeElement.className, 'intro-got');
  assert.ok(document.body.classList.contains(INTRO_OPEN_CLASS));
});

for (const [name, close] of [
  ['Got it', () => card().querySelector('.intro-got').click()],
  ['the close button', () => card().querySelector('.intro-close').click()],
  ['Escape', escape],
  [
    'briefing a spot',
    () => window.dispatchEvent(new CustomEvent(BRIEF_AT_EVENT)),
  ],
])
  test(`${name} closes the card for good`, () => {
    fresh();
    open();
    assert.ok(card());
    close();
    assert.equal(card(), null);
    assert.ok(!document.body.classList.contains(INTRO_OPEN_CLASS));
    assert.ok(localStorage.getItem(INTRO_SEEN_KEY));
    fresh({ keep: true });
    open();
    assert.equal(card(), null, 'not shown on the next visit');
  });

test('a visit that ends before the card is closed shows it again', () => {
  fresh();
  open();
  fresh({ keep: true });
  open();
  assert.ok(card());
});

test('blocked storage still shows the card and lets it close', () => {
  fresh();
  const blocked = () => {
    throw new Error('blocked');
  };
  open({ storage: { getItem: blocked, setItem: blocked } });
  assert.ok(card());
  escape();
  assert.equal(card(), null);
});

test('it waits for the loading screen, and stays out of an embedded map', async () => {
  fresh();
  open({ embedded: true });
  assert.equal(card(), null);

  const loader = document.createElement('div');
  loader.id = 'loading-screen';
  document.body.append(loader);
  open();
  assert.equal(card(), null);
  loader.classList.add('hidden');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(card());
});

test('"Full key any time" closes the card and opens the help panel', () => {
  fresh();
  const stopHelp = bindHelpPanel();
  open();
  card().querySelector('.intro-key').click();
  assert.equal(card(), null);
  assert.equal(document.getElementById('side-help-panel').hidden, false);
  stopHelp();
});

test('opening Help, History or Layers closes the card, and still opens them', () => {
  for (const make of [
    (button) => (button.id = 'side-help-button'),
    (button) => (button.id = 'side-replay-button'),
    (button) => {
      const bar = document.createElement('nav');
      bar.id = 'mobile-tab-bar';
      button.className = 'mobile-tab';
      document.body.append(bar);
      bar.append(button);
    },
  ]) {
    fresh();
    const button = document.createElement('button');
    make(button);
    if (!button.isConnected) document.body.append(button);
    let pressed = 0;
    button.addEventListener('click', () => (pressed += 1));
    open();
    button.click();
    assert.equal(card(), null);
    assert.equal(pressed, 1);
  }
});

test('raising the conditions sheet on a phone closes the card; a resting one does not', async () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  const { classList } = document.body;
  for (const raise of [
    () => classList.remove('region-sidebar-collapsed'),
    () => classList.add('region-sheet-dragging'),
  ]) {
    fresh();
    classList.add('mobile-shell', 'region-sidebar-collapsed');
    open();
    classList.add('something-else');
    await settle();
    assert.ok(card());
    raise();
    await settle();
    assert.equal(card(), null);
  }
  // On a laptop the sidebar sits beside the card.
  fresh();
  classList.add('region-sidebar-collapsed');
  open();
  classList.remove('region-sidebar-collapsed');
  await settle();
  assert.ok(card());
});

test('the wording: awareness only, signs not jamming, and empty is never clear', () => {
  const text = renderIntroCard(document).textContent;
  assert.match(text, /Awareness only, not for flight decisions/);
  assert.match(text, /GNSS interference signs/);
  assert.match(text, /any location in Israel/);
  assert.match(text, /No-fly zones ?Official ?Unofficial/);
  assert.match(text, /Verdict for a location/);
  assert.doesNotMatch(text, /jam|spoof/i);
  // "clear" is said once, to say an empty hex is not it.
  assert.equal(text.match(/clear/gi).length, 1);
  assert.match(text, /Nothing too few planes\. Not "clear"/);
  // The live stripes do not know whether planes came later.
  // The window is 24 h, so "today" could mean yesterday (issue 122).
  assert.match(
    text,
    new RegExp(`Stripes earlier in the last ${GNSS_LIVE_WINDOW_MS / 3.6e6} h`),
  );
  assert.doesNotMatch(text, /no planes since/);
});

test("the colours are the map's and the briefing's own", () => {
  const node = renderIntroCard(document);
  const [zones, hexes] = node.querySelectorAll('.intro-rows');
  assert.deepEqual(
    [...zones.querySelectorAll('rect')].map((r) => r.getAttribute('stroke')),
    [droneAirspaceAccent('C'), droneAirspaceAccent('U')],
  );
  const looks = [...hexes.querySelectorAll('polygon')];
  assert.equal(looks.length, 6);
  const strength = looks.slice(0, 3).map((hex) => {
    assert.equal(hex.getAttribute('fill'), GNSS_VIOLET.high);
    return Number(hex.getAttribute('fill-opacity'));
  });
  assert.ok(strength[0] > strength[1] && strength[1] > strength[2]);
  assert.ok(strength[0] < 1);
  assert.match(looks[3].getAttribute('fill'), /^url\(#intro-stripes\)$/);
  assert.equal(looks[4].getAttribute('fill'), 'none');
  assert.equal(looks[5].getAttribute('fill'), 'none');

  const pills = [...node.querySelectorAll('.intro-pill')];
  assert.deepEqual(
    pills.map((pill) => pill.textContent),
    ['GO', 'CAUTION', 'NO-GO'],
  );
  const css = read('../briefing/briefing.css');
  for (const [name, word] of [
    ['go', 'GO'],
    ['caution', 'CAUTION'],
    ['no-go', 'NO-GO'],
  ]) {
    const { color } = VERDICTS.find((verdict) => verdict.word === word);
    assert.match(css, new RegExp(`--${name}: ${color};`));
  }
});

test('a language change while it shows keeps the fold and the focus', async () => {
  fresh();
  open();
  card().querySelector('.intro-how').open = true;
  await setLocale('he');
  try {
    assert.match(card().textContent, /למודעות בלבד, לא להחלטות טיסה/);
    assert.match(card().textContent, /אין טיסה/);
    assert.match(card().textContent, /לא "תקין"/);
    assert.equal(card().querySelector('.intro-how').open, true);
    assert.equal(document.activeElement.className, 'intro-got');
    assert.ok(card().classList.contains('is-settled'));
  } finally {
    await setLocale('en');
  }
});

test('the page loads the card, and the styles keep the hint back and the motion optional', () => {
  assert.match(read('../../index.html'), /src="\/src\/ui\/introBoot\.js"/);
  assert.match(read('../../style.css'), /styles\/intro-card\.css/);
  const css = read('./styles/intro-card.css').replace(/\s+/g, ' ');
  assert.match(
    css,
    /prefers-reduced-motion: reduce\) \{ \.intro-layer, \.intro-card \{ animation: none;/,
  );
  assert.match(
    css,
    /body\.intro-open :is\(\.click-hint, \.gnss-note\) \{ visibility: hidden;/,
  );
  assert.match(css, /var\(--mobile-map-bottom, 80px\)/);
});

test('a scrolling intro card has a dark, thin scrollbar, never a white one (issue 66)', () => {
  const css = read('./styles/intro-card.css').replace(/\s+/g, ' ');
  const body = /\.intro-body \{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.match(body, /color-scheme: dark;/);
  assert.match(body, /scrollbar-width: thin;/);
  assert.match(
    body,
    /scrollbar-color: rgba\(255, 255, 255, 0\.2\) transparent;/,
  );
  assert.match(
    css,
    /\.intro-body::-webkit-scrollbar-track \{ background: transparent; \}/,
  );
});

test('in a mid-size window the card slides over the layers dock instead of squeezing', () => {
  const css = read('./styles/intro-card.css').replace(/\s+/g, ' ');
  const layer = /\.intro-layer \{([^}]*)\}/.exec(css)?.[1] ?? '';
  // Never narrower than 360px while the pane allows it: the left padding is
  // capped at the pane width minus the card and its right margin.
  assert.match(
    layer,
    /padding-left: max\( 16px, min\(calc\(var\(--side-dock-edge, 0px\) \+ 16px\), calc\(100% - 376px\)\) \);/,
  );
});

test('Escape with a dialog open leaves the card and the press alone', () => {
  fresh();
  open();
  const dialog = document.createElement('dialog');
  dialog.setAttribute('open', '');
  document.body.append(dialog);
  const event = new KeyboardEvent('keydown', {
    key: 'Escape',
    cancelable: true,
  });
  document.dispatchEvent(event);
  assert.equal(event.defaultPrevented, false);
  assert.ok(card());
});
