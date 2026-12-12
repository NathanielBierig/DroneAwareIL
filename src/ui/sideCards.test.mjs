import '../testSupport/registerDom.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createSideCards, sideCardParts } from './sideCards.js';

const zoneCard = {
  id: 'drone-airspace-card:official:1',
  title: 'Official restriction (AIP Israel, CAA) · LLP19',
  details: ['Below 120 m', 'Source: AIP Israel. Consult NOTAM', 'Informational only · not for flight planning'],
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
  assert.equal(card.querySelector('.side-card-title').textContent, zoneCard.title);
  assert.deepEqual(
    [...card.querySelectorAll('.side-card-detail')].map((p) => p.textContent),
    zoneCard.details,
  );
  assert.match(card.getAttribute('style') ?? '', /#ff3b30/);
  assert.equal(host.hitTest(10, 10), null, 'a map click never lands on a side card');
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
  assert.deepEqual(host.shown().map((c) => c.id), [hexCard.id]);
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
  assert.equal(document.querySelector('.side-card-title').textContent, '<b>x</b>');
});
