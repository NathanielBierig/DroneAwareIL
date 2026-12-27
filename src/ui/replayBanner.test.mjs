import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  bindReplayBanner,
  bindReplayCardNote,
  replayBannerParts,
} from './replayBanner.js';

const fakeBanner = () => {
  const part = () => ({ textContent: '' });
  const parts = { tag: part(), when: part(), note: part() };
  return {
    hidden: true,
    parts,
    querySelector: (selector) =>
      ({
        '.replay-banner-tag': parts.tag,
        '.replay-banner-when': parts.when,
        '.replay-banner-note': parts.note,
      })[selector] ?? null,
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
  };
};

const fakeLayer = () => {
  let listener = null;
  return {
    onReplayChange(fn) {
      listener = fn;
      return () => {
        listener = null;
      };
    },
    emit: (state) => listener?.(state),
    hasListener: () => listener !== null,
  };
};

test('the banner says REPLAY, the date and hour in UTC, and recorded data, not live', () => {
  const parts = replayBannerParts({ day: '2025-06-13', hour: 7 });
  assert.equal(parts.tag, 'REPLAY');
  assert.equal(parts.when, '13 Jun 2025, 07:00 UTC');
  assert.match(parts.note, /Recorded data, not live/);
  assert.match(parts.note, /adsb\.lol/);
});

test('no state, or a state that is not a real day and hour, has no banner', () => {
  assert.equal(replayBannerParts(null), null);
  assert.equal(replayBannerParts({ day: 'x', hour: 7 }), null);
  assert.equal(replayBannerParts({ day: '2025-06-13', hour: 40 }), null);
});

test('the banner shows while replaying and hides when live again', () => {
  const banner = fakeBanner();
  const layer = fakeLayer();
  const unbind = bindReplayBanner(layer, banner);
  assert.equal(banner.hidden, true);
  layer.emit({ day: '2025-06-13', hour: 7 });
  assert.equal(banner.hidden, false);
  assert.equal(banner.parts.tag.textContent, 'REPLAY');
  assert.equal(banner.parts.when.textContent, '13 Jun 2025, 07:00 UTC');
  layer.emit({ day: '2025-06-13', hour: 8 });
  assert.equal(banner.parts.when.textContent, '13 Jun 2025, 08:00 UTC');
  layer.emit(null);
  assert.equal(banner.hidden, true);
  assert.equal(banner.parts.when.textContent, '');
  unbind();
  assert.equal(layer.hasListener(), false);
});

test('while the REPLAY banner shows, the world time bar (Real-time, LIVE) is hidden', () => {
  const css = readFileSync(new URL('./styles/region-focus.css', import.meta.url), 'utf8');
  assert.match(
    css,
    /body:has\(#replay-banner:not\(\[hidden\]\)\)\s+#world-timeline\s*\{\s*display:\s*none/,
  );
});

test('binding with no banner element or no layer does nothing and never throws', () => {
  assert.doesNotThrow(() => bindReplayBanner(fakeLayer(), null)());
  assert.doesNotThrow(() => bindReplayBanner(null, fakeBanner())());
});

test('the conditions card note is on during a replay, off when live, and off again after it', () => {
  const note = { hidden: true };
  const layer = fakeLayer();
  const unbind = bindReplayCardNote(layer, note);
  assert.equal(note.hidden, true, 'live: no note');
  layer.emit({ day: '2025-06-13', hour: 7 });
  assert.equal(note.hidden, false, 'replaying: note');
  layer.emit({ day: '2025-06-13', hour: 8 });
  assert.equal(note.hidden, false, 'another hour: still there');
  layer.emit(null);
  assert.equal(note.hidden, true, 'live again: gone');
  unbind();
  assert.equal(layer.hasListener(), false);
});

test('the card note is already on when a replay started before it was bound', () => {
  const note = { hidden: true };
  const layer = {
    ...fakeLayer(),
    getReplayState: () => ({ day: '2025-06-13', hour: 7 }),
  };
  bindReplayCardNote(layer, note);
  assert.equal(note.hidden, false);
});

test('the card note does nothing without its element or the layer', () => {
  assert.doesNotThrow(() => bindReplayCardNote(fakeLayer(), null)());
  assert.doesNotThrow(() => bindReplayCardNote(null, { hidden: true })());
});

test('the card note sits in the conditions sidebar, hidden until a replay, with a Hebrew text', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const sidebar = /<aside id="region-sidebar"[\s\S]*?<\/aside>/.exec(html)[0];
  const [, attributes, text] =
    /<p id="replay-card-note"([^>]*)>([^<]*)<\/p>/.exec(sidebar) ?? [];
  assert.match(attributes ?? '', /\bhidden\b/);
  assert.match(attributes, /\bdata-i18n\b/);
  assert.equal(text, 'Live conditions, not the replayed day.');
  const he = JSON.parse(
    readFileSync(new URL('../i18n/locales/he.json', import.meta.url), 'utf8'),
  );
  assert.match(he[text] ?? '', /בזמן אמת/);
});

test('the banner publishes where it ends, for the popups under it (issue 84)', () => {
  const style = new Map();
  let observed = null;
  const sent = [];
  const view = {
    Event: class {
      constructor(type) {
        this.type = type;
      }
    },
    ResizeObserver: class {
      constructor(fn) {
        observed = fn;
      }
      observe() {}
      disconnect() {
        observed = null;
      }
    },
    addEventListener() {},
    removeEventListener() {},
  };
  let bottom = 81.4;
  const banner = {
    ...fakeBanner(),
    ownerDocument: {
      defaultView: view,
      dispatchEvent: (event) => sent.push(event.type),
      documentElement: {
        style: {
          setProperty: (name, value) => style.set(name, value),
          removeProperty: (name) => style.delete(name),
        },
      },
    },
    getBoundingClientRect: () => ({ bottom }),
  };
  const layer = fakeLayer();
  const stop = bindReplayBanner(layer, banner);
  layer.emit({ day: '2025-06-13', hour: 7 });
  observed();
  assert.equal(style.get('--replay-banner-space'), '90px');
  bottom = 130;
  observed();
  assert.equal(style.get('--replay-banner-space'), '138px');
  layer.emit(null);
  observed();
  assert.equal(style.has('--replay-banner-space'), false);
  assert.deepEqual(sent, Array(3).fill('gev:replay-banner-space'));
  stop();
  assert.equal(observed, null);
  assert.equal(layer.hasListener(), false);
});
