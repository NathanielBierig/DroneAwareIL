import test from 'node:test';
import assert from 'node:assert/strict';
import { bindPhoneSheet, openMapStrip, raisedSheetTop } from './phoneSheet.js';
import { PHONE_MAX_PX } from './collapse.js';

// A <body> that reports class writes the way a browser does: once it has a
// class attribute, add, remove and toggle rewrite it and notify observers even
// when the class list does not change. Records are delivered by drain(), with
// a cap, so a self-feeding observer fails the test instead of hanging it.
function fixture(width) {
  const classes = new Set();
  let hasClass = false;
  let pending = false;
  let observer = null;
  const written = () => {
    hasClass = true;
    pending = true;
  };
  const body = {
    classList: {
      contains: (name) => classes.has(name),
      add(name) {
        classes.add(name);
        written();
      },
      remove(name) {
        classes.delete(name);
        if (hasClass) written();
      },
      toggle(name, on = !classes.has(name)) {
        classes[on ? 'add' : 'delete'](name);
        if (hasClass || on) written();
      },
    },
    style: { setProperty() {}, removeProperty() {} },
    getAttribute: () => null,
    hasAttribute: () => false,
    setAttribute() {},
    removeAttribute() {},
  };
  const win = {
    innerWidth: width,
    innerHeight: 900,
    addEventListener() {},
    removeEventListener() {},
    setTimeout() {},
    MutationObserver: class {
      constructor(callback) {
        observer = callback;
      }
      observe() {}
      disconnect() {}
    },
  };
  return {
    body,
    bind: () =>
      bindPhoneSheet({
        win,
        doc: { body, getElementById: () => null },
        sidebar: null,
        toggle: null,
      }),
    drain(limit = 50) {
      let deliveries = 0;
      while (pending && deliveries < limit) {
        pending = false;
        deliveries += 1;
        observer();
      }
      return deliveries;
    },
  };
}

for (const [name, width] of [
  ['desktop', PHONE_MAX_PX + 600],
  ['phone', PHONE_MAX_PX - 100],
]) {
  test(`${name}: another owner's body class does not loop the sheet`, () => {
    const f = fixture(width);
    f.bind();
    f.body.classList.add('ctx-tab-labels');
    assert.ok(f.drain() <= 2, 'the observer must settle');
  });
}

const sheetDoc = (classes, height) => ({
  body: {
    classList: { contains: (name) => classes.includes(name) },
    getAttribute: () => null,
    style: { getPropertyValue: () => height },
  },
  getElementById: (id) =>
    id === 'region-sidebar'
      ? { getBoundingClientRect: () => ({ bottom: 773 }) }
      : { offsetHeight: 24 },
});

test('the raised sheet covers the map from its grab bar down, on a phone only', () => {
  const phone = { innerWidth: PHONE_MAX_PX };
  assert.equal(raisedSheetTop(phone, sheetDoc([], '439px')), 310);
  assert.equal(
    raisedSheetTop(phone, sheetDoc(['region-sidebar-collapsed'], '52px')),
    null,
    'down: nothing to move out from under',
  );
  assert.equal(raisedSheetTop(phone, sheetDoc([], '')), null);
  assert.equal(
    raisedSheetTop({ innerWidth: PHONE_MAX_PX + 1 }, sheetDoc([], '439px')),
    null,
    'desktop',
  );
});

test('held sideways, the open map is what the panel and the bar leave, on either side', () => {
  const win = { innerWidth: 874, matchMedia: () => ({ matches: true }) };
  const doc = (classes, sheet, bar) => ({
    ...sheetDoc(classes, ''),
    getElementById: (id) => ({
      getBoundingClientRect: () => (id === 'region-sidebar' ? sheet : bar),
    }),
  });
  const box = (left, right) => ({ left, right, width: right - left });
  assert.deepEqual(openMapStrip(win, doc([], box(0, 399), box(810, 874))), { from: 399, to: 810 });
  assert.deepEqual(openMapStrip(win, doc([], box(475, 874), box(0, 64))), { from: 64, to: 475 });
  const down = doc(['region-sidebar-collapsed'], box(69, 389), box(810, 874));
  assert.equal(openMapStrip(win, down), null);
  assert.equal(openMapStrip({ innerWidth: 390 }, doc([], box(14, 376), box(0, 390))), null);
});
