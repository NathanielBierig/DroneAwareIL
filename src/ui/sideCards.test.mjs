import '../testSupport/registerDom.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  coversPoint,
  createSideCards,
  sideCardParts,
  BANNER_SPACE_EVENT,
} from './sideCards.js';

const zoneCard = {
  id: 'drone-airspace-card:official:1',
  title: 'Official restriction (AIP Israel, CAA) · LLP19',
  details: [
    'Below 120 m',
    'Source: AIP Israel. Consult NOTAM',
    'Informational only · not for flight planning',
  ],
  accent: '#ff3b30',
};
const hexCard = {
  id: 'gnss-hex-card:abc',
  title: 'Interference indicators in the last 3 h',
  details: ['Last seen 1 h ago', ''],
  accent: '#6d28d9',
};

const fresh = () => {
  document.body.replaceChildren();
  return createSideCards({ document });
};

test('a card shows its title and every detail line, beside the dock, not on the map', () => {
  const host = fresh();
  host.setEntries('drone-airspace', [zoneCard]);
  const column = document.getElementById('side-cards');
  assert.ok(column, 'the column is made on first use');
  assert.equal(column.hidden, false);
  const card = column.querySelector('.side-card');
  assert.equal(
    card.querySelector('.side-card-title').textContent,
    zoneCard.title,
  );
  assert.deepEqual(
    [...card.querySelectorAll('.side-card-detail')].map((p) => p.textContent),
    zoneCard.details,
  );
  assert.match(card.getAttribute('style') ?? '', /#ff3b30/);
  assert.equal(
    host.hitTest(10, 10),
    null,
    'a map click never lands on a side card',
  );
});

test('the zone card and the hex card stack, each in its own slot', () => {
  const host = fresh();
  host.setEntries('drone-airspace', [zoneCard]);
  host.setEntries('gnss-hex', [hexCard]);
  assert.deepEqual(
    host.shown().map((c) => c.sourceId),
    ['drone-airspace', 'gnss-hex'],
  );
  host.setEntries('drone-airspace', []);
  assert.deepEqual(
    host.shown().map((c) => c.id),
    [hexCard.id],
  );
  host.clearSource('gnss-hex');
  assert.equal(document.getElementById('side-cards').hidden, true);
});

test('a hidden source keeps its card off screen until shown again', () => {
  const host = fresh();
  host.setEntries('drone-airspace', [zoneCard]);
  host.setVisible('drone-airspace', false);
  assert.equal(document.getElementById('side-cards').hidden, true);
  host.setVisible('drone-airspace', true);
  assert.equal(document.querySelectorAll('.side-card').length, 1);
});

test('the close button hides the card until its layer publishes a new one', () => {
  const host = fresh();
  host.setEntries('drone-airspace', [zoneCard]);
  document.querySelector('.side-card-close').click();
  assert.equal(document.querySelectorAll('.side-card').length, 0);
  host.setEntries('drone-airspace', [zoneCard]);
  assert.equal(document.querySelectorAll('.side-card').length, 1);
});

test('blank detail lines are dropped and text is never read as markup', () => {
  const parts = sideCardParts({ ...hexCard, title: '<b>x</b>' });
  assert.deepEqual(parts.details, ['Last seen 1 h ago']);
  const host = fresh();
  host.setEntries('gnss-hex', [{ ...hexCard, title: '<b>x</b>' }]);
  assert.equal(document.querySelector('.side-card-title b'), null);
  assert.equal(
    document.querySelector('.side-card-title').textContent,
    '<b>x</b>',
  );
});

// Issue 43: two cards stacked down the middle of a narrow map were in the way.
const css = readFileSync(
  new URL('./styles/side-dock.css', import.meta.url),
  'utf8',
);
const rule = (selector) => {
  const start = css.indexOf(`\n${selector} {`);
  assert.notEqual(start, -1, `no rule for ${selector}`);
  return css.slice(start, css.indexOf('}', start));
};

test('cards sit side by side along the top of the map, wrapping when it is narrow', () => {
  const column = rule('.side-cards');
  assert.match(column, /top: 12px;/);
  assert.match(column, /flex-flow: row wrap;/);
  assert.match(column, /left: calc\(var\(--side-dock-edge\) \+ 12px\);/);
  // The page body already ends at the brief; 48px clears its hide button.
  assert.match(column, /right: 48px;/);
  assert.match(rule('.side-card'), /flex: 1 1 260px;/);
  assert.match(rule('.side-card'), /max-width: 300px;/);
});

test('in Hebrew the cards still start at the left, and read right to left', () => {
  assert.match(
    rule("html[dir='rtl'] .side-cards"),
    /flex-direction: row-reverse;/,
  );
});

// Issue 51: the cards are compact, shrink by themselves, and never sit on the
// clicked point.
const longCard = {
  ...zoneCard,
  details: [
    'Below 120 m',
    'Source: AIP Israel. Consult NOTAM',
    'Informational only',
  ],
};

function timed() {
  document.body.replaceChildren();
  const map = document.createElement('div');
  map.id = 'cesiumContainer';
  document.body.appendChild(map);
  const timers = new Map();
  let next = 0;
  let clock = 10_000;
  const host = createSideCards({
    document,
    setTimeout: (fn) => (timers.set(++next, fn), next),
    clearTimeout: (id) => timers.delete(id),
    now: () => clock,
  });
  const pointer = (type, x, y) =>
    map.dispatchEvent(
      new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }),
    );
  return {
    host,
    tapMap(x = 500, y = 400) {
      pointer('pointerdown', x, y);
      pointer('pointerup', x, y);
    },
    touchMap: () => pointer('pointerdown', 500, 400),
    runTimers() {
      for (const [id, fn] of [...timers]) {
        timers.delete(id);
        fn();
      }
    },
    wait: (ms) => (clock += ms),
  };
}

const find = (selector) => document.querySelector(selector);
const mode = () => find('.side-card').dataset.mode;
const shownLines = () =>
  [...document.querySelectorAll('.side-card-detail')]
    .filter((line) => !line.closest('[hidden]'))
    .map((line) => line.textContent);

test('a new card shows the title and key fact; More reveals the rest, AIP wording included', () => {
  const { host } = timed();
  host.setEntries('drone-airspace', [longCard]);
  assert.equal(mode(), 'open');
  assert.deepEqual(shownLines(), ['Below 120 m']);
  assert.equal(
    document.querySelectorAll('.side-card-detail').length,
    3,
    'nothing is removed',
  );
  find('.side-card-more').click();
  assert.deepEqual(shownLines(), longCard.details);
  assert.equal(find('.side-card-more').getAttribute('aria-expanded'), 'true');
  find('.side-card-more').click();
  assert.deepEqual(shownLines(), ['Below 120 m']);
});

test('after a few seconds only the title line is left; a click on it opens the card in full', () => {
  const { host, runTimers } = timed();
  host.setEntries('drone-airspace', [longCard]);
  runTimers();
  assert.equal(mode(), 'collapsed');
  assert.deepEqual(shownLines(), []);
  assert.equal(find('.side-card-more').hidden, true);
  find('.side-card-fold').click();
  assert.deepEqual(shownLines(), longCard.details);
  runTimers();
  assert.equal(mode(), 'full', 'a card the visitor opened stays open');
});

test('touching the map folds the cards; the same card published again stays folded', () => {
  const { host, touchMap, wait } = timed();
  host.setEntries('drone-airspace', [longCard]);
  touchMap();
  assert.equal(mode(), 'collapsed');
  wait(5000);
  host.setEntries('drone-airspace', [longCard]);
  assert.equal(mode(), 'collapsed', 'a data refresh does not reopen it');
});

test('clicking the same spot again opens its card again', () => {
  const { host, tapMap } = timed();
  host.setEntries('drone-airspace', [longCard]);
  tapMap();
  host.setEntries('drone-airspace', [longCard]);
  assert.equal(mode(), 'open');
});

test('the cards move aside when they would cover the clicked point', () => {
  const card = {
    left: 300,
    right: 600,
    top: 12,
    bottom: 100,
    width: 300,
    height: 88,
  };
  assert.equal(coversPoint([card], { x: 400, y: 50 }), true);
  assert.equal(
    coversPoint([card], { x: 620, y: 50 }),
    true,
    'the reticle needs room too',
  );
  assert.equal(coversPoint([card], { x: 400, y: 400 }), false);

  const { host, tapMap } = timed();
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = function () {
    const place = this.parentElement?.dataset.place;
    return place === 'end' ? { ...card, left: 900, right: 1200 } : card;
  };
  try {
    tapMap(400, 50);
    host.setEntries('drone-airspace', [longCard]);
    assert.equal(find('#side-cards').dataset.place, 'end');
    tapMap(400, 500);
    host.setEntries('drone-airspace', [longCard]);
    assert.equal(find('#side-cards').dataset.place, '');
    // The map slid the clicked spot under the cards: they step aside again.
    host.moveTap(400, 50);
    assert.equal(find('#side-cards').dataset.place, 'end');
  } finally {
    HTMLElement.prototype.getBoundingClientRect = original;
  }
});

test('cards check the clicked point again when the REPLAY banner moves them (issue 84)', () => {
  const card = {
    left: 300,
    right: 600,
    top: 89,
    bottom: 141,
    width: 300,
    height: 52,
  };
  let bannerShown = false;
  const { host, tapMap } = timed();
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = function () {
    if (this.parentElement?.dataset.place)
      return { ...card, top: 500, bottom: 552 };
    return bannerShown ? card : { ...card, top: 12, bottom: 64 };
  };
  try {
    tapMap(400, 108);
    host.setEntries('drone-airspace', [longCard]);
    assert.equal(find('#side-cards').dataset.place, '');
    bannerShown = true;
    document.dispatchEvent(new Event(BANNER_SPACE_EVENT));
    assert.notEqual(
      find('#side-cards').dataset.place,
      '',
      'moved off the point',
    );
    bannerShown = false;
    document.dispatchEvent(new Event(BANNER_SPACE_EVENT));
    assert.equal(find('#side-cards').dataset.place, '', 'and back');
  } finally {
    HTMLElement.prototype.getBoundingClientRect = original;
  }
});

test('the AIP line and link stay readable, and a folded title keeps two lines (issue 75)', () => {
  assert.match(rule('.side-card-detail'), /white-space: pre-line;/);
  assert.match(rule('.side-card-detail'), /overflow-wrap: anywhere;/);
  const folded = rule(".side-card[data-mode='collapsed'] .side-card-fold");
  assert.match(folded, /-webkit-line-clamp: 2;/);
  assert.doesNotMatch(folded, /nowrap/);
});

test('a pinned line shows under the folded title, and only there (owner, 2026-12-25)', () => {
  const host = fresh();
  const line = 'AIP snapshot, AMDT 002/2026. Consult NOTAM.';
  host.setEntries('drone-airspace', [
    { ...zoneCard, details: [`Prohibited\n${line}`, 'more'], pinned: line },
  ]);
  host.setEntries('gnss-hex', [hexCard]);
  const [zone, hex] = document.querySelectorAll('.side-card');
  const pinned = zone.querySelector('.side-card-pinned');
  assert.equal(pinned.hidden, true, 'the open card already has the line');
  zone.querySelector('.side-card-fold').click();
  assert.equal(zone.dataset.mode, 'collapsed');
  assert.equal(pinned.hidden, false);
  assert.equal(pinned.textContent, line);
  assert.equal(
    hex.querySelector('.side-card-pinned'),
    null,
    'other cards have none',
  );
  zone.querySelector('.side-card-fold').click();
  assert.equal(pinned.hidden, true);
});

// Issue 91: Escape closes the popups, after anything that is open over them.
const pressEscape = (target = document.body) => {
  const event = new KeyboardEvent('keydown', {
    key: 'Escape',
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
};

test('one Escape closes every popup and is used up; with none it is left alone', () => {
  const host = fresh();
  host.setEntries('drone-airspace', [zoneCard]);
  host.setEntries('gnss-hex', [hexCard]);
  assert.equal(pressEscape().defaultPrevented, true);
  assert.deepEqual(host.shown(), []);
  assert.equal(pressEscape().defaultPrevented, false);
});

test('Escape waits for an open dialog, a taken press, and typing in a field', () => {
  const host = fresh();
  host.setEntries('drone-airspace', [zoneCard]);
  const field = document.createElement('input');
  const dialog = document.createElement('dialog');
  document.body.append(field, dialog);

  assert.equal(pressEscape(field).defaultPrevented, false);
  dialog.setAttribute('open', '');
  pressEscape();
  dialog.removeAttribute('open');
  // Help, a menu or a panel took the press first.
  const take = (event) => event.preventDefault();
  document.addEventListener('keydown', take);
  pressEscape();
  document.removeEventListener('keydown', take);
  assert.equal(host.shown().length, 1);
});

test('focus inside a popup goes back where it was when Escape closes it', () => {
  const host = fresh();
  const before = document.createElement('button');
  document.body.append(before);
  host.setEntries('drone-airspace', [zoneCard]);
  before.focus();
  const close = document.querySelector('.side-card-close');
  close.focus();
  document
    .getElementById('side-cards')
    .dispatchEvent(
      new FocusEvent('focusin', { bubbles: true, relatedTarget: before }),
    );
  pressEscape(close);
  // Not assert.equal: a failing diff of two DOM nodes runs out of memory.
  assert.ok(document.activeElement === before, 'focus is back');
});

test('the layer is told when Escape or × dismisses its card', () => {
  const host = fresh();
  let told = 0;
  const card = { ...zoneCard, onDismiss: () => told++ };
  host.setEntries('drone-airspace', [card]);
  document.querySelector('.side-card-close').click();
  assert.equal(told, 1);
  host.setEntries('drone-airspace', [card]);
  pressEscape();
  assert.equal(told, 2);
});

// A phone with the conditions sheet raised: its top is at `sheetTop`, the
// column's cards stack from `top` (place '') or sit on the floor (place 'low').
function phone({ sheetTop, cardHeight = 100, bannerBottom = 0 }) {
  document.body.replaceChildren();
  document.body.className = 'mobile-shell';
  const rect = (left, top, width, height) => ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  });
  const sidebar = document.createElement('aside');
  sidebar.id = 'region-sidebar';
  sidebar.getBoundingClientRect = () => rect(14, sheetTop, 362, 773 - sheetTop);
  document.body.append(sidebar);
  if (bannerBottom) {
    const banner = document.createElement('div');
    banner.id = 'replay-banner';
    banner.getBoundingClientRect = () => rect(10, 40, 370, bannerBottom - 40);
    document.body.append(banner);
  }
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = function () {
    const column = this.closest?.('#side-cards');
    if (!column) return rect(0, 0, 0, 0);
    if (this === column) return rect(10, 40, 370, 0);
    if (this.classList.contains('side-card--gave-way')) return rect(0, 0, 0, 0);
    // The showing cards stack, as on a phone (one full row each).
    const tall = (card) =>
      card.classList.contains('side-card--gave-way')
        ? 0
        : card.dataset.mode === 'collapsed'
          ? cardHeight / 3
          : cardHeight;
    const cards = [...column.children];
    const sum = (list) => list.reduce((n, card) => n + tall(card), 0);
    const above = sum(cards.slice(0, cards.indexOf(this)));
    const top = column.dataset.place === 'low' ? sheetTop - 6 - sum(cards) : 40;
    return rect(10, top + above, 370, tall(this));
  };
  const host = createSideCards({
    document,
    setTimeout: () => 0,
    clearTimeout() {},
  });
  const tapMap = (x, y) => {
    const map = document.createElement('div');
    map.id = 'cesiumContainer';
    document.body.append(map);
    for (const type of ['pointerdown', 'pointerup'])
      map.dispatchEvent(
        new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }),
      );
  };
  const restore = () => {
    HTMLElement.prototype.getBoundingClientRect = original;
    document.body.className = '';
  };
  return { host, tapMap, restore };
}

test('phone: a card moves off the spot but stays above the open sheet (issue 121)', () => {
  const view = phone({ sheetTop: 310 });
  view.tapMap(180, 112);
  view.host.setEntries('drone-airspace', [zoneCard]);
  const column = document.getElementById('side-cards');
  assert.equal(column.dataset.place, 'low');
  assert.equal(
    column.style.getPropertyValue('--side-cards-floor'),
    `${window.innerHeight - 310 + 6}px`,
    'low means above the sheet, not the bottom of the map',
  );
  assert.equal(column.querySelector('.side-card').dataset.mode, 'open');
  view.restore();
});

test('phone: short of room a card folds to its title, with no room it hides (issue 121)', () => {
  let view = phone({ sheetTop: 200 });
  view.tapMap(180, 112);
  view.host.setEntries('drone-airspace', [zoneCard]);
  let column = document.getElementById('side-cards');
  assert.equal(column.querySelector('.side-card').dataset.mode, 'collapsed');
  assert.ok(!column.classList.contains('side-cards--away'));
  view.restore();

  // The sheet at full height.
  view = phone({ sheetTop: 30 });
  view.host.setEntries('drone-airspace', [zoneCard]);
  column = document.getElementById('side-cards');
  assert.ok(column.classList.contains('side-cards--away'));
  view.restore();
});

test('phone: the Layers sheet and a full conditions sheet hide the cards (issue 121)', () => {
  const css = readFileSync(
    new URL('./styles/side-dock.css', import.meta.url),
    'utf8',
  );
  assert.match(
    css,
    /body\.mobile-shell\[data-mobile-sheet\] \.side-cards,\s*body\.mobile-shell \.side-cards\.side-cards--away \{\s*visibility: hidden;/,
  );
});

test('phone: one card gives way before both do, the zone first (issue 121)', () => {
  // Banner to 90, sheet at 250, spot at 150: one folded title fits under it.
  const view = phone({ sheetTop: 250, cardHeight: 120, bannerBottom: 90 });
  view.tapMap(180, 150);
  view.host.setEntries('drone-airspace', [zoneCard]);
  view.host.setEntries('gnss-hex', [hexCard]);
  const column = document.getElementById('side-cards');
  const gone = (source) =>
    column
      .querySelector(`[data-source="${source}"]`)
      .classList.contains('side-card--gave-way');
  assert.ok(!column.classList.contains('side-cards--away'));
  assert.ok(gone('drone-airspace'));
  assert.ok(!gone('gnss-hex'));
  view.restore();
});

test('phone: a card covers the spot marker rather than show nothing (issue 121)', () => {
  // Between the banner (90) and the sheet (200) no title clears a spot at 140.
  const view = phone({ sheetTop: 200, cardHeight: 120, bannerBottom: 90 });
  view.tapMap(180, 140);
  view.host.setEntries('gnss-hex', [hexCard]);
  const column = document.getElementById('side-cards');
  assert.ok(!column.classList.contains('side-cards--away'));
  assert.equal(column.dataset.place, 'low');
  view.restore();
});

test('phone: a card stays above the zone warning, as it comes and goes (issue 133)', async () => {
  const view = phone({ sheetTop: 310 });
  const note = document.createElement('div');
  note.id = 'zones-note';
  note.hidden = true;
  note.getBoundingClientRect = () =>
    note.hidden
      ? { width: 0, height: 0, left: 0, right: 0, top: 0, bottom: 0 }
      : { width: 366, height: 40, left: 12, right: 378, top: 264, bottom: 304 };
  document.body.append(note);
  view.tapMap(180, 112);
  view.host.setEntries('gnss-hex', [hexCard]);
  const column = document.getElementById('side-cards');
  const floor = () => column.style.getPropertyValue('--side-cards-floor');
  const above = (top) => `${window.innerHeight - top + 6}px`;
  assert.equal(floor(), above(310));
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  note.hidden = false;
  await settle();
  assert.equal(floor(), above(310 - 6 - 40));
  assert.ok(!column.classList.contains('side-cards--away'));
  note.hidden = true;
  await settle();
  assert.equal(floor(), above(310));
  view.restore();
});
