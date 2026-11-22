import assert from 'node:assert/strict';
import test from 'node:test';
import { newcombeDifference, wilsonInterval } from './stats.mjs';

const near = (a, b, tol = 0.002) =>
  assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

test('wilson of 5 in 10 is symmetric about one half', () => {
  const { low, high, p } = wilsonInterval(5, 10);
  near(p, 0.5);
  near(low, 0.2366);
  near(high, 0.7634);
});

test('wilson of 0 in 10 has an upper bound, a zero lower bound', () => {
  const { low, high, p } = wilsonInterval(0, 10);
  assert.equal(p, 0);
  assert.equal(low, 0);
  near(high, 0.2775);
});

test('wilson of 10 in 10 has a lower bound, a one upper bound', () => {
  const { low, high } = wilsonInterval(10, 10);
  near(low, 0.7225);
  assert.equal(high, 1);
});

test('wilson of nothing is undefined, not zero', () => {
  const r = wilsonInterval(0, 0);
  assert.equal(r.n, 0);
  assert.ok(Number.isNaN(r.p));
  assert.ok(Number.isNaN(r.low) && Number.isNaN(r.high));
});

test('wilson rejects impossible counts', () => {
  assert.throws(() => wilsonInterval(11, 10), RangeError);
  assert.throws(() => wilsonInterval(-1, 10), RangeError);
  assert.throws(() => wilsonInterval(1.5, 10), RangeError);
});

test('a wider confidence level gives a wider interval', () => {
  const a = wilsonInterval(5, 10, 1.645);
  const b = wilsonInterval(5, 10, 2.576);
  assert.ok(b.high - b.low > a.high - a.low);
});

// Newcombe (1998), method 10, worked example: 56/70 vs 48/80.
test('newcombe difference matches the published worked example', () => {
  const d = newcombeDifference(56, 70, 48, 80);
  near(d.diff, 0.2, 1e-9);
  near(d.low, 0.0524, 0.002);
  near(d.high, 0.3339, 0.002);
});

test('newcombe of equal rates straddles zero', () => {
  const d = newcombeDifference(10, 50, 10, 50);
  assert.equal(d.diff, 0);
  assert.ok(d.low < 0 && d.high > 0);
});

test('newcombe with an empty group is undefined', () => {
  const d = newcombeDifference(0, 0, 3, 10);
  assert.ok(Number.isNaN(d.diff));
});
