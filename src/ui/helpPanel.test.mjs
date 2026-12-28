import '../testSupport/registerDom.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setLocale } from '../i18n/index.js';
import { helpSharedCollapsed } from './helpLayers.js';
import {
  PULSE_CLASS,
  bindHelpPanel,
  pulseOnceWhenShown,
  renderHelpContent,
} from './helpPanel.js';

const fresh = () => {
  document.body.replaceChildren();
  document.body.className = '';
};
const text = () => document.getElementById('side-help-panel').textContent;

test('the "?" button is on the page from the start and opens and closes the panel', () => {
  fresh();
  const stop = bindHelpPanel();
  const button = document.getElementById('side-help-button');
  const panel = document.getElementById('side-help-panel');
  assert.ok(button);
  assert.equal(panel.hidden, true);
  assert.equal(button.getAttribute('aria-label'), 'Help and map key');

  button.click();
  assert.equal(panel.hidden, false);
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  assert.ok(document.body.classList.contains('help-open'));

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(panel.hidden, true);
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.ok(!document.body.classList.contains('help-open'));

  button.click();
  panel.querySelector('.help-close').click();
  assert.equal(panel.hidden, true);

  stop();
  assert.equal(document.getElementById('side-help-button'), null);
  assert.equal(document.getElementById('side-help-panel'), null);
});

test('closing gives focus back to the button; the ring shows for the keyboard only', () => {
  fresh();
  const stop = bindHelpPanel();
  const button = document.getElementById('side-help-button');
  const close = document.querySelector('.help-close');
  const asked = [];
  button.focus = (options) => asked.push(options?.focusVisible);
  const click = (detail) => new MouseEvent('click', { bubbles: true, detail });
  button.click();
  close.dispatchEvent(click(1)); // a tap or a mouse click
  button.click();
  close.dispatchEvent(click(0)); // Enter or Space on the button
  button.click();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  assert.deepEqual(asked, [false, true, true]);
  stop();
});

test('the help covers briefing, verdicts, zones, the six hex looks, no data and replay', () => {
  fresh();
  const stop = bindHelpPanel();
  document.getElementById('side-help-button').click();
  const all = text();
  for (const part of [
    'Click anywhere on the map, or search a place',
    'GO',
    'CAUTION',
    'NO-GO',
    'NO DATA',
    'Official restriction (AIP Israel, CAA)',
    'Unofficial zone',
    'Grey area: we hold no zone data there',
    'Last 3 h: high, low-accuracy share over 20%',
    'Last 3 h: medium, low-accuracy share 10–20%',
    'Last 3 h: low, low-accuracy share up to 10%',
    'Indicators earlier in 24 h',
    'Aircraft seen, no indicators in 24 h',
    'Not the same as clear',
    'What "no data" means',
    'Replay a recorded day',
  ])
    assert.ok(all.includes(part), `help says: ${part}`);
  // Six hex looks (the map key's), three zone colours.
  const keys = document.querySelectorAll('.help-key');
  assert.equal(keys.length, 2);
  assert.equal(keys[0].children.length, 3);
  assert.equal(keys[1].children.length, 6);
  stop();
});

test('the disclaimer is first and says all three things', () => {
  const body = renderHelpContent(document);
  const note = body.firstElementChild;
  assert.ok(note.classList.contains('help-disclaimer'));
  assert.match(note.textContent, /Awareness only, not for flight decisions\./);
  assert.match(note.textContent, /An empty sky is not a clear sky\./);
  assert.match(note.textContent, /Military aircraft are not shown\./);
});

test('it links to the page on how we tested the GNSS warning', () => {
  const link = renderHelpContent(document).querySelector('a.help-link');
  // In the map's language (issue 67).
  assert.equal(link.getAttribute('href'), '/results.html?lang=en');
  assert.equal(link.textContent, 'How we tested the GNSS warning');
});

test('no missing data is ever worded as clear', () => {
  const all = renderHelpContent(document).textContent;
  assert.doesNotMatch(all, /no data (is|means) clear/i);
  assert.match(all, /No data is not the same as clear\./);
});

test('opening the help closes an open layers panel, and the layers button closes the help', () => {
  fresh();
  const rail = document.createElement('div');
  rail.className = 'gev-panel-rail--left';
  const layersButton = document.createElement('button');
  layersButton.dataset.railItem = 'data-panel';
  rail.append(layersButton);
  const layers = document.createElement('div');
  layers.id = 'data-panel';
  layers.className = 'active';
  layersButton.addEventListener('click', () =>
    layers.classList.toggle('collapsed'),
  );
  document.body.append(rail, layers);

  const stop = bindHelpPanel();
  const panel = document.getElementById('side-help-panel');
  document.getElementById('side-help-button').click();
  assert.equal(panel.hidden, false);
  assert.ok(layers.classList.contains('collapsed'), 'layers panel closed');

  layersButton.click();
  assert.equal(panel.hidden, true, 'help closed by the layers button');
  assert.ok(!layers.classList.contains('collapsed'), 'layers panel open again');
  stop();
});

test('on a phone the help leaves the layers panel alone', () => {
  fresh();
  document.body.classList.add('mobile-shell');
  const rail = document.createElement('div');
  rail.className = 'gev-panel-rail--left';
  const layersButton = document.createElement('button');
  layersButton.dataset.railItem = 'data-panel';
  rail.append(layersButton);
  const layers = document.createElement('div');
  layers.id = 'data-panel';
  layers.className = 'active';
  layersButton.addEventListener('click', () =>
    layers.classList.toggle('collapsed'),
  );
  document.body.append(rail, layers);
  const stop = bindHelpPanel();
  document.getElementById('side-help-button').click();
  assert.ok(!layers.classList.contains('collapsed'));
  stop();
});

test('the map page loads the help', () => {
  const html = readFileSync(
    new URL('../../index.html', import.meta.url),
    'utf8',
  );
  assert.match(
    html,
    /<script type="module" src="\/src\/ui\/helpBoot\.js"><\/script>/,
  );
});

test('the help key matches the map key for thin and empty hexes', () => {
  // UX review 2026-12-13: help said "Nothing drawn" while the map and its key
  // draw faint outlines for those hexes.
  fresh();
  const stop = bindHelpPanel();
  document.getElementById('side-help-button').click();
  assert.match(text(), /Empty: not enough aircraft\. Not the same as clear\./);
  assert.doesNotMatch(text(), /Nothing drawn/);
  stop();
});

test('the help names the AIP edition behind the official zones, with the official link', () => {
  const body = renderHelpContent(document);
  const line = body.querySelector('.help-aip-edition');
  assert.ok(line, 'edition line');
  assert.match(line.textContent, /AIRAC AMDT 002\/2026/);
  assert.match(line.textContent, /2026-11-26/);
  assert.equal(
    line.querySelector('a').getAttribute('href'),
    'https://www.gov.il/en/pages/electronic-aip',
  );
  assert.match(line.textContent, /snapshot/);
  assert.match(line.textContent, /Consult NOTAM/);
});

function pulseFixture({ loader = true } = {}) {
  document.body.replaceChildren();
  let screen = null;
  if (loader) {
    screen = document.createElement('div');
    screen.id = 'loading-screen';
    document.body.append(screen);
  }
  const button = document.createElement('button');
  document.body.append(button);
  const timers = [];
  const setTimer = (fn, ms) => {
    timers.push({ fn, ms });
    return timers.length;
  };
  const runTimers = () => {
    for (const timer of timers.splice(0)) timer.fn();
  };
  return { screen, button, timers, setTimer, runTimers };
}

test('the ? pulses once after the loading screen hides, then stays still (issue 64)', async () => {
  const f = pulseFixture();
  pulseOnceWhenShown({
    doc: document,
    button: f.button,
    setTimer: f.setTimer,
    clearTimer: () => {},
  });
  assert.equal(f.timers.length, 0, 'nothing while the map is loading');
  f.screen.classList.add('hidden');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(f.timers.length, 1);
  f.runTimers();
  assert.equal(f.button.classList.contains(PULSE_CLASS), true);
  f.button.dispatchEvent(new Event('animationend'));
  assert.equal(f.button.classList.contains(PULSE_CLASS), false);
  // The fallback timer finds nothing left to do, and the class never returns.
  f.runTimers();
  f.screen.classList.remove('hidden');
  f.screen.classList.add('hidden');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(f.timers.length, 0);
  assert.equal(f.button.classList.contains(PULSE_CLASS), false);
});

test('with no loading screen the ? pulses at once; reduced motion still ends it', () => {
  const f = pulseFixture({ loader: false });
  pulseOnceWhenShown({
    doc: document,
    button: f.button,
    setTimer: f.setTimer,
    clearTimer: () => {},
  });
  f.runTimers();
  assert.equal(f.button.classList.contains(PULSE_CLASS), true);
  // No animation runs (reduced motion, or a desktop): the timer ends it.
  f.runTimers();
  assert.equal(f.button.classList.contains(PULSE_CLASS), false);
});

test('the ? carries a Help label for the phone bar', () => {
  fresh();
  bindHelpPanel({ document });
  const label = document.querySelector('#side-help-button .side-bar-label');
  assert.equal(label.textContent, 'Help');
  assert.equal(label.getAttribute('aria-hidden'), 'true');
});

test('Hebrew: the verdict words match the conditions card (issue 66)', () => {
  fresh();
  setLocale('he');
  try {
    const stop = bindHelpPanel();
    document.getElementById('side-help-button').click();
    const words = [
      ...document.querySelectorAll('#side-help-panel .help-verdict-word'),
    ].map((word) => word.textContent);
    assert.deepEqual(words, ['תקין', 'זהירות', 'אין טיסה', 'אין נתונים']);
    stop();
  } finally {
    setLocale('en');
  }
});

// Issue 92: the help gives back the layers panel it closed.
function layersFixture({ open = true } = {}) {
  fresh();
  const rail = document.createElement('div');
  rail.className = 'gev-panel-rail--left';
  const layersButton = document.createElement('button');
  layersButton.dataset.railItem = 'data-panel';
  rail.append(layersButton);
  const layers = document.createElement('div');
  layers.id = 'data-panel';
  layers.className = open ? 'active' : 'active collapsed';
  layersButton.addEventListener('click', () =>
    layers.classList.toggle('collapsed'),
  );
  document.body.append(rail, layers);
  const stop = bindHelpPanel();
  return {
    stop,
    layers,
    layersButton,
    help: document.getElementById('side-help-button'),
    isOpen: () => !layers.classList.contains('collapsed'),
  };
}

test('closing the help, any way, reopens the layers panel it closed', () => {
  const { help, isOpen, stop } = layersFixture();
  const ways = [
    () => help.click(),
    () => document.querySelector('.help-close').click(),
    () =>
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })),
  ];
  for (const close of ways) {
    help.click();
    assert.equal(isOpen(), false);
    close();
    assert.equal(isOpen(), true);
  }
  stop();
});

test('a layers panel the visitor closed stays closed', () => {
  const { help, isOpen, stop } = layersFixture({ open: false });
  help.click();
  assert.equal(helpSharedCollapsed('data-panel'), undefined);
  help.click();
  assert.equal(isOpen(), false);
  stop();
});

test('a share link records the panel as the visitor left it, not as the help holds it', () => {
  const { help, layersButton, isOpen, stop } = layersFixture();
  help.click();
  assert.equal(helpSharedCollapsed('data-panel'), false);
  assert.equal(helpSharedCollapsed('other-panel'), undefined);
  layersButton.click();
  assert.equal(isOpen(), true, 'Layers opens while the help is open');
  assert.equal(helpSharedCollapsed('data-panel'), undefined);
  stop();
});

test('layers opened another way during the help is the visitor’s to keep or close', async () => {
  const { help, layers, isOpen, stop } = layersFixture();
  help.click();
  // The F key toggles the panel without a click on the strip.
  layers.classList.remove('collapsed');
  await new Promise((resolve) => setTimeout(resolve, 0));
  layers.classList.add('collapsed');
  help.click();
  assert.equal(isOpen(), false);
  stop();
});

test('Escape that something else took, or an open dialog, leaves the help open', () => {
  fresh();
  const stop = bindHelpPanel();
  const panel = document.getElementById('side-help-panel');
  document.getElementById('side-help-button').click();
  const press = () => {
    const event = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    document.dispatchEvent(event);
    return event;
  };
  const dialog = document.createElement('dialog');
  dialog.setAttribute('open', '');
  document.body.append(dialog);
  assert.equal(press().defaultPrevented, false);
  assert.equal(panel.hidden, false);
  dialog.remove();
  assert.equal(press().defaultPrevented, true);
  assert.equal(panel.hidden, true);
  stop();
});

// Issue 94: a phone is tapped, and has no side bar.
test('on a phone the help says tap and names the panel and bar on screen', async () => {
  fresh();
  document.body.classList.add('mobile-shell');
  const phone = renderHelpContent(document).textContent;
  assert.match(phone, /Tap anywhere on the map/);
  assert.match(phone, /Conditions panel at the bottom of the screen/);
  assert.match(phone, /Tap History in the bottom bar/);
  assert.doesNotMatch(phone, /click|sidebar|side strip|Press/i);
  await setLocale('he');
  try {
    const hebrew = renderHelpContent(document).textContent;
    assert.match(hebrew, /חפשו מקום בחלונית התנאים למטה/);
    assert.match(hebrew, /לחצו על "היסטוריה" למטה/);
    assert.doesNotMatch(hebrew, /בסרגל התנאים|בפס הצד/);
  } finally {
    await setLocale('en');
    document.body.className = '';
  }
  const desktop = renderHelpContent(document).textContent;
  assert.match(desktop, /Click anywhere on the map/);
  assert.match(desktop, /in the side strip/);
});
