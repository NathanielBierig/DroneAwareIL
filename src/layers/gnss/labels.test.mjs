import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyArea, clusterConfidence, LABEL_TEXT } from './labels.js';

const cluster = (maxAircraft, hours = 1) => ({ maxAircraft, hours });

test('clusterConfidence: under 5 aircraft is no cluster', () => {
  assert.equal(clusterConfidence(cluster(4, 3)), null);
});

test('clusterConfidence: 5 to 9 aircraft is medium', () => {
  assert.equal(clusterConfidence(cluster(5)), 'medium');
  assert.equal(clusterConfidence(cluster(9, 4)), 'medium');
});

test('clusterConfidence: 10 or more on two separate hours is high, one hour stays medium', () => {
  assert.equal(clusterConfidence(cluster(10, 2)), 'high');
  assert.equal(clusterConfidence(cluster(57, 1)), 'medium');
});

test('classifyArea: accuracy flag alone is jamming-like', () => {
  const out = classifyArea({ enoughAircraft: true, accuracyFlag: true, cluster: cluster(0) });
  assert.equal(out.label, 'jamming-like');
});

test('classifyArea: cluster alone is spoofing-like with its confidence', () => {
  const out = classifyArea({ enoughAircraft: true, accuracyFlag: false, cluster: cluster(12, 3) });
  assert.equal(out.label, 'spoofing-like');
  assert.equal(out.confidence, 'high');
});

test('classifyArea: both is mixed', () => {
  const out = classifyArea({ enoughAircraft: true, accuracyFlag: true, cluster: cluster(6) });
  assert.equal(out.label, 'mixed');
});

test('classifyArea: a cluster counts even when accuracy data is thin', () => {
  const out = classifyArea({ enoughAircraft: false, accuracyFlag: false, cluster: cluster(8) });
  assert.equal(out.label, 'spoofing-like');
});

test('classifyArea: thin data with no cluster is not-enough-data, never clear', () => {
  const out = classifyArea({ enoughAircraft: false, accuracyFlag: false, cluster: cluster(0) });
  assert.equal(out.label, 'not-enough-data');
});

test('classifyArea: enough aircraft and nothing flagged is none-in-held-data, never "clear"', () => {
  const out = classifyArea({ enoughAircraft: true, accuracyFlag: false, cluster: cluster(0) });
  assert.equal(out.label, 'none-in-held-data');
  assert.doesNotMatch(LABEL_TEXT['none-in-held-data'], /\bclear\b/i);
});

test('wording: no label text claims jamming or spoofing as fact', () => {
  for (const text of Object.values(LABEL_TEXT)) {
    assert.doesNotMatch(text, /\b(is|are|was) (being )?(jammed|spoofed)\b/i);
  }
  assert.match(LABEL_TEXT['spoofing-like'], /not where a transmitter is/);
});

test('every label carries a colour class and a disclaimer', () => {
  for (const key of ['jamming-like', 'spoofing-like', 'mixed', 'none-in-held-data', 'not-enough-data']) {
    const out = classifyArea({
      enoughAircraft: key !== 'not-enough-data',
      accuracyFlag: key === 'jamming-like' || key === 'mixed',
      cluster: cluster(key === 'spoofing-like' || key === 'mixed' ? 6 : 0),
    });
    assert.equal(out.label, key);
    assert.ok(out.tone && out.disclaimer);
  }
});
