import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { homeHashFor } from './homeView.js';
import { SIDE_TOP_GAP_PX, snapHeights } from '../regionSidebar/sheetSnap.js';
import { isPhoneWindow, LANDSCAPE_PHONE_QUERY, phoneQuery } from './phone.js';

const touch = {
  matchMedia: (query) => ({ matches: query === LANDSCAPE_PHONE_QUERY }),
};
const mouse = { matchMedia: () => ({ matches: false }) };

test('a narrow window is a phone, and so is one held sideways', () => {
  assert.equal(isPhoneWindow(390, 700, mouse), true);
  assert.equal(isPhoneWindow(844, 700, touch), true);
  assert.equal(isPhoneWindow(1000, 700, mouse), false);
  assert.equal(isPhoneWindow(844, 700, {}), false);
});

test('a phone held sideways gets the home view without a side panel', () => {
  assert.equal(
    homeHashFor('', { viewportWidth: 844, phone: true }),
    homeHashFor('', { viewportWidth: 390 }),
  );
});

const styles = new URL('../ui/styles/', import.meta.url);
const queries = readdirSync(styles)
  .filter((name) => name.endsWith('.css'))
  .flatMap((name) =>
    [
      ...readFileSync(new URL(name, styles), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .matchAll(/@media([^{]*)\{/g),
    ].map(([, query]) => [name, query.trim().replace(/\s+/g, ' ')]),
  );

test('every phone query in the stylesheets also takes a phone held sideways', () => {
  const phone = queries.filter(([, q]) =>
    /^\(max-width: (700|720|767\.98)px\)/.test(q),
  );
  assert.ok(phone.length >= 9);
  for (const [name, query] of phone) {
    const px = /[\d.]+/.exec(query)[0];
    assert.equal(query, phoneQuery(px), name);
  }
});

test('every desktop query leaves out a phone held sideways, without "not"', () => {
  const desktop = queries.filter(([, q]) =>
    /\(min-width: (701|721)px\)/.test(q),
  );
  assert.ok(desktop.length >= 4);
  for (const [name, query] of desktop) {
    const px = /\(min-width: (701|721)px\)/.exec(query)[1];
    const max = /( and \(max-width: \d+px\))?$/.exec(query.split(', ')[0])[0];
    assert.equal(
      query,
      [
        '(min-width: 961px)',
        `(min-width: ${px}px) and (min-height: 501px)`,
        `(min-width: ${px}px) and (pointer: fine)`,
        `(min-width: ${px}px) and (pointer: none)`,
      ]
        .map((part) => part + max)
        .join(', '),
      name,
    );
  }
});

test('held sideways, the full sheet is taller than the half one', () => {
  // 390px high, about 80px of tab bar and credits, a 24px grab bar.
  const side = snapHeights(390, 80, 24, SIDE_TOP_GAP_PX);
  assert.ok(side.full > side.half);
});
