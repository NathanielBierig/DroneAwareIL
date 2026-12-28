// A language change reaches what is already on screen (issue 120).
import assert from 'node:assert/strict';
import test from 'node:test';
import { setLocale } from '../i18n/index.js';
import { bindReplayBanner } from './replayBanner.js';

test('the REPLAY banner changes language at once, and back', () => {
  const parts = {
    '.replay-banner-tag': {},
    '.replay-banner-when': {},
    '.replay-banner-note': {},
  };
  const banner = { hidden: true, querySelector: (s) => parts[s] };
  let emit;
  const stop = bindReplayBanner(
    { onReplayChange: (fn) => ((emit = fn), () => {}) },
    banner,
  );
  const words = () => Object.values(parts).map((p) => p.textContent);
  emit({ day: '2023-10-16', hour: 11 });
  const english = words();
  setLocale('he');
  const hebrew = words();
  setLocale('en');
  assert.equal(hebrew[0], 'הפעלה חוזרת');
  assert.match(hebrew[1], /16.*2023.*11:00/);
  assert.deepEqual(words(), english);
  stop();
  setLocale('he');
  assert.deepEqual(words(), english, 'stopped: no more listening');
  setLocale('en');
});
