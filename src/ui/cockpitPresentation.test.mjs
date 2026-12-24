import test from 'node:test';
import assert from 'node:assert/strict';
import { setLocale } from '../i18n/index.js';
import {
  formatCockpitCoordinate,
  formatCockpitWindDirection,
} from './cockpitPresentation.js';

test('wind just west of north reads 0°, not 360°', () => {
  assert.equal(formatCockpitWindDirection(90), 'E · 90°');
  assert.equal(formatCockpitWindDirection(0), 'N · 0°');
  assert.equal(formatCockpitWindDirection(359.4), 'N · 359°');
  assert.equal(formatCockpitWindDirection(359.6), 'N · 0°');
});

test('cockpit position directions are Hebrew on the Hebrew page', (t) => {
  const read = () =>
    [
      formatCockpitCoordinate(31.5, 'N', 'S'),
      formatCockpitCoordinate(-31.5, 'N', 'S'),
      formatCockpitCoordinate(34.8, 'E', 'W'),
      formatCockpitCoordinate(-34.8, 'E', 'W'),
    ].map((text) => text.replace(/[\u2066\u2068\u2069]/g, ''));
  t.after(() => setLocale('en'));
  setLocale('en');
  assert.deepEqual(read(), ['31.500°N', '31.500°S', '34.800°E', '34.800°W']);
  setLocale('he');
  assert.deepEqual(read(), [
    '31.500° צ׳',
    '31.500° ד׳',
    '34.800° מז׳',
    '34.800° מע׳',
  ]);
  // The degree sign stays on the number's side in right-to-left text.
  assert.match(
    formatCockpitCoordinate(31.5, 'N', 'S'),
    /\u2066\u2068?31\.500\u2069?°\u2069 צ׳/,
  );
});
