import assert from 'node:assert/strict';
import test from 'node:test';
import { bindPinnedVerdict } from './pinnedVerdict.js';

function fakeDom() {
  const clicks = [];
  const pin = { hidden: true, addEventListener: (_e, fn) => clicks.push(fn) };
  const verdict = {};
  const scrolled = [];
  const root = {
    parentElement: null,
    querySelector: (sel) => (sel === '.pin' ? pin : sel === '.verdict' ? verdict : null),
    scrollIntoView: (opts) => scrolled.push(opts),
  };
  return { root, pin, verdict, clicks, scrolled };
}

class FakeIO {
  constructor(cb) {
    this.cb = cb;
    FakeIO.last = this;
  }
  observe(el) {
    this.el = el;
  }
  disconnect() {
    this.off = true;
  }
}

const entry = (isIntersecting, bottom) => ({ isIntersecting, boundingClientRect: { bottom }, rootBounds: { top: 100 } });

test('the bar shows only once the verdict has scrolled above the top', () => {
  const dom = fakeDom();
  bindPinnedVerdict(dom.root, FakeIO);
  FakeIO.last.cb([entry(true, 300)]);
  assert.equal(dom.pin.hidden, true);
  FakeIO.last.cb([entry(false, 90)]);
  assert.equal(dom.pin.hidden, false);
  // Below the visible area (a sheet not scrolled yet): stays hidden.
  FakeIO.last.cb([entry(false, 900)]);
  assert.equal(dom.pin.hidden, true);
});

test('a verdict that is not laid out (the sheet is down) does not count as scrolled away', () => {
  const dom = fakeDom();
  bindPinnedVerdict(dom.root, FakeIO);
  FakeIO.last.cb([
    { isIntersecting: false, boundingClientRect: { bottom: 0, height: 0 }, rootBounds: { top: 100 } },
  ]);
  assert.equal(dom.pin.hidden, true, 'raised later, the bar would cover the awareness notice');
});

test('clicking the bar scrolls back up to the top of the briefing', () => {
  const dom = fakeDom();
  bindPinnedVerdict(dom.root, FakeIO);
  dom.clicks[0]();
  assert.equal(dom.scrolled.length, 1);
  assert.equal(dom.scrolled[0].block, 'start');
});

test('a new briefing replaces the old watcher', () => {
  bindPinnedVerdict(fakeDom().root, FakeIO);
  const first = FakeIO.last;
  bindPinnedVerdict(fakeDom().root, FakeIO);
  assert.equal(first.off, true);
});

test('no IntersectionObserver (node) or no briefing: nothing breaks', () => {
  assert.equal(bindPinnedVerdict(fakeDom().root, undefined), null);
  assert.equal(bindPinnedVerdict(null, FakeIO), null);
});
