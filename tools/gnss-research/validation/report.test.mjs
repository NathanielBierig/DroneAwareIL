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

const spaceWeather = () => ({
  days: ['2023-09-18', '2023-09-19', '2023-09-20', '2023-09-21'],
  maxByDay: new Map([
    ['2023-09-18', 5],
    ['2023-09-19', 6.333],
    ['2023-09-20', 3.667],
  ]),
  disturbed: ['2023-09-18', '2023-09-19'],
  sensitivity: { ...result(), excludeDays: ['2023-09-18', '2023-09-19'] },
});

const renderSW = () =>
  renderReport(result(), table, {
    generated: '2026-11-22',
    spaceWeather: spaceWeather(),
  });

test('without space weather the section is absent', () => {
  assert.doesNotMatch(render(), /## Space weather/);
});

test('the space-weather section lists each day with its maximum Kp and flag', () => {
  const md = renderSW();
  assert.match(md, /## Space weather/);
  assert.match(md, /\| 2023-09-19 \| 6\.3 \| yes \|/);
  assert.match(md, /\| 2023-09-20 \| 3\.7 \| no \|/);
});

test('a day with no Kp row reads no data, not a quiet day', () => {
  assert.match(renderSW(), /\| 2023-09-21 \| no data \| no data \|/);
});

test('it credits GFZ and the CC BY 4.0 licence', () => {
  const md = renderSW();
  assert.match(md, /GFZ German Research Centre for Geosciences/);
  assert.match(md, /CC BY 4\.0/);
});

test('it reports a sensitivity run without the disturbed days', () => {
  const md = renderSW();
  assert.match(md, /Sensitivity: disturbed days excluded/);
  assert.match(md, /2023-09-18, 2023-09-19/);
});

test('it states that a disturbed day weakens the evidence', () => {
  assert.match(renderSW(), /weaker evidence/i);
});

test('Israel on non-event days is reported, labelled as not a negative control', () => {
  const r = {
    ...result(),
    otherDays: [{ region: 'israel', days: ['2023-09-13', '2023-09-14'], ...tallyOf(3, 40) }],
  };
  const md = renderReport(r, table, { generated: '2026-11-22' });
  assert.match(md, /## Israel on days outside the documented events/);
  assert.match(md, /3 of 40/);
  assert.match(md, /2 days/);
  assert.match(md, /not a negative control/i);
});

test('a report without other-days data still renders', () => {
  assert.doesNotMatch(render(), /outside the documented events/);
});

test('the report compares event days with other Israel days, with an interval', () => {
  const r = {
    ...result(),
    recall: { tested: 58, flagged: 54, rate: rate(54, 58) },
    otherDays: [{ region: 'israel', days: ['2023-09-13'], ...tallyOf(20, 40) }],
  };
  const md = renderReport(r, table, { generated: '2026-11-22' });
  assert.match(md, /Documented event days minus other days: \+43\.1 points \(95% CI/);
});
