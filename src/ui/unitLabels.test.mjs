import test from 'node:test';
import assert from 'node:assert/strict';
import { setLocale } from '../i18n/index.js';
import { formatQuantity, formatScaleLabel, unitLabel } from './unitLabels.js';

test('English readings and scales read exactly as the unit ids', () => {
  setLocale('en');
  assert.equal(unitLabel('km/h'), 'km/h');
  assert.equal(unitLabel('°C'), '°C');
  assert.equal(unitLabel('dBZ'), 'dBZ');
  assert.equal(unitLabel(''), '');
  assert.equal(formatQuantity(95, 'kt'), '95 kt');
  assert.equal(formatQuantity(1006, 'hPa'), '1006 hPa');
  assert.equal(
    formatQuantity(22, 'km/h', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }),
    '22.0 km/h',
  );
  assert.deepEqual(
    ['0.1', '-40', '1050+', '300+', 'Calm'].map(formatScaleLabel),
    ['0.1', '-40', '1050+', '300+', 'Calm'],
  );
});

test('Hebrew keeps the decimal point, no digit grouping, and isolates the quantity', () => {
  try {
    setLocale('he');
    assert.equal(
      formatQuantity(22, 'km/h', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }),
      `\u206822.0\u00a0${unitLabel('km/h')}\u2069`,
    );
    assert.match(formatQuantity(1050, 'hPa'), /^\u20681050\u00a0/);
    // Scale labels are isolated too; a minus sign gets a left-to-right mark.
    assert.deepEqual(['0.1', '-40', '1050+'].map(formatScaleLabel), [
      '\u20680.1\u2069',
      '\u2068\u200e-40\u2069',
      '\u20681050+\u2069',
    ]);
  } finally {
    setLocale('en');
  }
});

test('a unit symbol keeps a no-break space after the number in Hebrew', () => {
  try {
    setLocale('he');
    assert.equal(formatQuantity(95, 'kt'), '\u206895\u00a0kt\u2069');
  } finally {
    setLocale('en');
  }
});
