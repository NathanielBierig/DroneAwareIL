import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KP_DISTURBED,
  dailyMaxKp,
  disturbedDays,
  parseKpJson,
} from './spaceweather.mjs';

const payload = {
  Kp: [3.333, 6.333, 2, 4.667],
  datetime: [
    '2023-09-18T21:00:00Z',
    '2023-09-19T03:00:00Z',
    '2023-09-19T06:00:00Z',
    '2023-09-20T00:00:00Z',
  ],
};

test('parseKpJson pairs each time with its Kp', () => {
  const rows = parseKpJson(payload);
  assert.equal(rows.length, 4);
  assert.deepEqual(rows[1], { t: '2023-09-19T03:00:00Z', kp: 6.333 });
});

test('parseKpJson rejects mismatched or missing arrays', () => {
  assert.throws(() => parseKpJson({ Kp: [1], datetime: [] }), /mismatch/i);
  assert.throws(() => parseKpJson({}), /Kp/);
  assert.throws(() => parseKpJson(null), /Kp/);
});

test('parseKpJson drops non-finite Kp values rather than inventing zeros', () => {
  const rows = parseKpJson({
    Kp: [1, null, 3],
    datetime: ['2023-09-19T00:00:00Z', '2023-09-19T03:00:00Z', '2023-09-19T06:00:00Z'],
  });
  assert.equal(rows.length, 2);
});

test('dailyMaxKp is the highest 3-hour Kp of each UTC day', () => {
  const max = dailyMaxKp(parseKpJson(payload));
  assert.equal(max.get('2023-09-18'), 3.333);
  assert.equal(max.get('2023-09-19'), 6.333);
  assert.equal(max.get('2023-09-20'), 4.667);
});

test('a day with no Kp rows is absent, not zero', () => {
  assert.equal(dailyMaxKp(parseKpJson(payload)).has('2023-09-21'), false);
});

test('the disturbed threshold is Kp 5, the NOAA G1 storm level', () => {
  assert.equal(KP_DISTURBED, 5);
});

test('disturbedDays lists days at or above the threshold, sorted', () => {
  const days = disturbedDays(dailyMaxKp(parseKpJson(payload)));
  assert.deepEqual(days, ['2023-09-19']);
  const edge = dailyMaxKp(
    parseKpJson({ Kp: [5], datetime: ['2023-09-21T00:00:00Z'] }),
  );
  assert.deepEqual(disturbedDays(edge), ['2023-09-21']);
});
