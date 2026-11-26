import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bindReplayBanner, replayBannerParts } from './replayBanner.js';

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
