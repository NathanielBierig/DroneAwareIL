import assert from 'node:assert/strict';
import test from 'node:test';
import { setLocale } from '../i18n/index.js';
import { keepUnits, t } from './i18nText.js';
import { freshnessText, verdictLabel, zoneSummary } from './sidebarText.js';
import { AIP_NOTE, aipNote } from './zoneInfo.js';

const plain = (s) => s.replace(/[⁨⁩]/g, '');

test('English is unchanged', () => {
  setLocale('en');
  assert.equal(t('Wind at {height} m', { height: 120 }), 'Wind at 120 m');
  assert.equal(aipNote(), AIP_NOTE);
});

test('in Hebrew a unit stays inside the isolate of its number', () => {
  setLocale('he');
  try {
    assert.equal(keepUnits('a ⁨120⁩ m.'), 'a ⁨120 m⁩.');
    assert.equal(keepUnits('⁨3.5⁩%'), '⁨3.5%⁩');
    assert.equal(keepUnits('⁨3⁩ mice'), '⁨3⁩ mice');
    // A Hebrew unit (מ׳) reads right after its isolated number in a right-to-left line.
    assert.match(t('Wind at {height} m', { height: 120 }), /⁨120⁩ מ׳/);
  } finally {
    setLocale('en');
  }
});

test('Hebrew side bar text: verdicts, zones, freshness and the AIP note', () => {
  setLocale('he');
  try {
    assert.equal(verdictLabel('NO-GO'), 'אין טיסה');
    assert.equal(verdictLabel('GO'), 'תקין');
    assert.match(zoneSummary({ status: 'none', zones: [] }), /לא אותו דבר כמו פנוי/);
    const now = Date.parse('2026-12-12T10:00:00Z');
    assert.match(plain(freshnessText({ now, weatherObservedAt: null, gnssAgeMs: NaN })), /^נתונים נכון ל:/);
    // The CAA conditions: the gov.il link and "Consult NOTAM" stay as written.
    const note = plain(aipNote());
    assert.ok(note.includes('https://www.gov.il/en/pages/electronic-aip'));
    assert.ok(note.includes('Consult NOTAM'));
    assert.ok(note.includes('AIP Israel ENR 5.1'));
  } finally {
    setLocale('en');
  }
});
