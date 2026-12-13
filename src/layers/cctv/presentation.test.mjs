// The CCTV summary line names the CAL badge, the source kind and the view
// band in the page language; unknown codes stay as uppercase codes.
import assert from 'node:assert/strict';
import test from 'node:test';
import { setLocale, t } from '../../i18n/index.js';
import {
  summaryCalLabel,
  summarySourceLabel,
  summaryViewBandLabel,
} from './presentation.js';

function inLocale(locale, run) {
  setLocale(locale);
  try {
    return run();
  } finally {
    setLocale('en');
  }
}

test('English keeps the summary codes', () => {
  assert.equal(summaryCalLabel('raw-prior'), 'RAW PRIOR');
  assert.equal(summarySourceLabel('image'), 'IMAGE');
  assert.equal(summarySourceLabel('hls'), 'HLS');
  assert.equal(summaryViewBandLabel('street'), 'STREET');
  assert.equal(summaryViewBandLabel('none'), 'NONE');
});

test('Hebrew summary values are translated', () => {
  inLocale('he', () => {
    assert.equal(summaryCalLabel('raw-prior'), 'הערכה ראשונית');
    assert.equal(summaryCalLabel('calibrated'), 'מכויל');
    assert.equal(summarySourceLabel('IMAGE'), 'תמונה');
    assert.equal(summarySourceLabel('mjpeg'), 'MJPEG');
    assert.equal(summaryViewBandLabel('street'), t('STREET', { context: 'view band' }));
    assert.notEqual(summaryViewBandLabel('street'), 'STREET');
  });
});
