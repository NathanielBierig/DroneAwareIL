import assert from 'node:assert/strict';
import test from 'node:test';
import { renderReport } from './report.mjs';

const rate = (successes, n) => {
  const p = n ? successes / n : NaN;
  return {
    successes,
    n,
    p,
    low: n ? Math.max(0, p - 0.1) : NaN,
    high: n ? Math.min(1, p + 0.1) : NaN,
  };
};
const tallyOf = (flagged, tested) => ({
  tested,
  flagged,
  rate: rate(flagged, tested),
  missingDays: [],
});

const result = () => ({
  params: { minAircraft: 10, thresholdPercent: 10 },
  positives: [
    {
      id: 'tlv',
      label: 'Tel Aviv FIR, 16 Oct 2023',
      region: 'israel',
      days: ['2023-10-16'],
      ...tallyOf(54, 58),
    },
  ],
  recall: { tested: 58, flagged: 54, rate: rate(54, 58) },
  control: tallyOf(0, 182),
  controlled: [
    {
      id: 'jt',
      label: 'Jammertest 2023',
      region: 'andoya',
      test: tallyOf(6, 20),
      baseline: tallyOf(1, 18),
      post: tallyOf(0, 0),
      missingDays: ['2023-09-27'],
      testVsBaseline: { diff: 0.24, low: 0.02, high: 0.44 },
      testVsPost: { diff: NaN, low: NaN, high: NaN },
    },
  ],
  precisionInSample: {
    ...rate(54, 54),
    flagged: 54,
    caveat: 'Depends on the prevalence of positive cell-days.',
  },
});

const table = { note: 'GPSJam agreement is not evidence.', events: [] };
const render = () => renderReport(result(), table, { generated: '2026-11-22' });

test('the report carries the headline numbers', () => {
  const md = render();
  assert.match(md, /54 of 58/);
  assert.match(md, /0 of 182/);
  assert.match(md, /Tel Aviv FIR, 16 Oct 2023/);
});

test('it says interference indicators and denies per-hex validation', () => {
  const md = render();
  assert.match(md, /interference indicators/i);
  assert.match(md, /not validation of any single hex/i);
});

test('it never states jamming or spoofing as established fact', () => {
  assert.doesNotMatch(
    render(),
    /confirmed jamming|detected jamming|proves? (jamming|spoofing)/i,
  );
});

test('missing days and empty groups are shown as no data, not as zero', () => {
  const md = render();
  assert.match(md, /2023-09-27/);
  assert.match(md, /no data/i);
});

test('it states the parameters and the non-independence caveat', () => {
  const md = render();
  assert.match(md, /at least 10 aircraft/i);
  assert.match(md, /10%/);
  assert.match(md, /not independent/i);
});

test('it states the precision caveat', () => {
  assert.match(render(), /prevalence/i);
});

test('it lists the limits and ends with the awareness notice', () => {
  const md = render();
  assert.match(md, /## Limits/);
  assert.match(md, /Awareness only, not for flight decisions\./);
});

test('it contains no em dashes', () => {
  assert.doesNotMatch(render(), /—/);
});
