import assert from 'node:assert/strict';
import test from 'node:test';
import { jumpLines, nearestKnownPlace } from './reportJumps.mjs';

const rate = (successes, n) => {
  const p = n ? successes / n : NaN;
  return {
    successes,
    n,
    p,
    low: n ? Math.max(0, p - 0.001) : NaN,
    high: n ? p + 0.001 : NaN,
  };
};

const analysis = () => ({
  positives: [
    {
      id: 'e1',
      label: 'Tel Aviv FIR, 16 Oct 2023',
      days: ['2023-10-16'],
      pairs: 58404,
      jumps: 28,
      jumpAircraft: 23,
      rate: rate(28, 58404),
    },
  ],
  control: {
    days: ['2023-10-16'],
    pairs: 1277215,
    jumps: 5,
    jumpAircraft: 1,
    rate: rate(5, 1277215),
  },
  israelOtherDays: {
    days: ['2023-09-14'],
    pairs: 0,
    jumps: 0,
    jumpAircraft: 0,
    rate: rate(0, 0),
    note: 'Israel on days outside the documented events. Not a negative control.',
  },
  persistentAttractors: [
    { lat: 32, lon: 34.9, days: ['2023-10-16', '2023-10-25'], events: 30, aircraft: 25 },
  ],
  crossTab: {
    tested: 58,
    degradedAndJump: 10,
    degradedOnly: 44,
    jumpOnly: 3,
    neither: 1,
  },
  params: { minAircraft: 10, thresholdPercent: 10, attractorMinEvents: 3, attractorMinAircraft: 2 },
});

const text = () => jumpLines(analysis()).join('\n');

test('Ben Gurion is the nearest known place to 32.0 N 34.9 E', () => {
  const p = nearestKnownPlace(32.0, 34.9);
  assert.match(p.name, /Ben Gurion/);
  assert.ok(p.km < 5);
});

test('a point far from every known place has none', () => {
  assert.equal(nearestKnownPlace(10, 10), null);
});

test('the section states the jump definition', () => {
  assert.match(text(), /700 m\/s/);
  assert.match(text(), /10 km/);
});

test('the rates table lists events, control and other days', () => {
  const md = text();
  assert.match(md, /Tel Aviv FIR, 16 Oct 2023 \| 58404 \| 28/);
  assert.match(md, /Control region/);
  assert.match(md, /not a negative control/i);
});

test('a group with no pairs reads no data, not zero', () => {
  assert.match(text(), /Israel, other days[^\n]*no data/);
});

test('a persistent attractor is described by place, never by cause', () => {
  const md = text();
  assert.match(md, /32\.0 N, 34\.9 E/);
  assert.match(md, /Ben Gurion/);
  assert.match(md, /where, not why|a place, not a cause/i);
});

test('the cross-tab lists all four combinations', () => {
  const md = text();
  assert.match(md, /Low accuracy and a position jump \| 10/);
  assert.match(md, /Low accuracy only \| 44/);
  assert.match(md, /Position jump only \| 3/);
  assert.match(md, /Neither \| 1/);
});

test('it says the two indicators can disagree and names no cause', () => {
  const md = text();
  assert.match(md, /can disagree/i);
  assert.doesNotMatch(md, /confirmed spoofing|detected spoofing|proves? spoofing/i);
});

test('with no persistent attractor it says so plainly', () => {
  const a = analysis();
  a.persistentAttractors = [];
  assert.match(jumpLines(a).join('\n'), /No place recurred/i);
});

test('it contains no em dashes', () => {
  assert.doesNotMatch(text(), /—/);
});
