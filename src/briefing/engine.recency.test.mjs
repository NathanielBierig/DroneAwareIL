// Issue 17: the briefing's GNSS reason follows the map's recency look.
// Design: docs/superpowers/specs/2026-12-12-briefing-gnss-recency.md (option B).
import assert from 'node:assert/strict';
import test from 'node:test';
import { setLocale } from '../i18n/index.js';
import { assessBriefing } from './engine.js';

const NOW = Date.parse('2026-12-12T12:00:00Z');
const H = 3_600_000;

const gnss = (over = {}) => ({
  coverage: 'observed',
  aircraft: 200,
  degraded: 3,
  percent: 1,
  level: 'low',
  ageMs: 30_000,
  look: 'normal',
  flaggedAgoMs: null,
  ...over,
});
const metar = {
  icao: 'LLBG',
  distanceKm: 12,
  observedAt: NOW - 20 * 60_000,
  windKt: 6,
  gustKt: null,
  visibilityM: 16_000,
  visibilityAtLeast: true,
  ceilingFt: null,
  flightCategory: 'VFR',
  raw: 'METAR LLBG 221140Z 24006KT CAVOK 20/10 Q1015',
};
const run = (g, extra = {}) =>
  assessBriefing({ now: NOW, altitudeM: 120, gnss: gnss(g), weather: metar, ...extra });
const gnssReason = (b) => b.reasons.find((r) => r.component === 'gnss');

test('flagged within 3 h is a caution even when the 24 h level is low', () => {
  const b = run({ look: 'recent', flaggedAgoMs: H });
  const r = gnssReason(b);
  assert.equal(r.id, 'gnss-recent');
  assert.equal(r.severity, 'caution');
  assert.match(r.text, /flagged/i);
  assert.match(r.text, /does not show the cause/i);
  assert.equal(b.verdict, 'CAUTION');
});

// Issue 56: a recent flag takes the map's share level. The live report: a hex
// flagged 6 minutes ago whose 24 h share is up to 10% was NO-GO; it is LOW and
// a caution, as the map draws it ("Last 3 h: low").
test('issue 56: flagged 6 m ago with a low 24 h share is a caution, never NO-GO', () => {
  for (const aircraft of [null, 'small-quad', 'fpv']) {
    const b = run({ look: 'recent', flaggedAgoMs: 6 * 60_000, level: 'low', percent: 1.4 }, { aircraft });
    const r = gnssReason(b);
    assert.equal(r.id, 'gnss-recent');
    assert.equal(r.severity, 'caution');
    assert.equal(b.verdict, 'CAUTION');
    assert.match(r.text, /24-hour share is low \(up to 10%/);
    assert.match(r.text, /Not the same as clear/);
  }
});

test('flagged earlier with no aircraft since is a caution, never clear', () => {
  const r = gnssReason(run({ look: 'earlier-unseen', flaggedAgoMs: 5 * H }));
  assert.equal(r.id, 'gnss-earlier-unseen');
  assert.equal(r.severity, 'caution');
  assert.match(r.text, /no aircraft since/i);
  assert.match(r.text, /not the same as clear/i);
});

test('flagged earlier with normal reports since is ok and says when it was flagged', () => {
  const b = run({ look: 'earlier-cleared', flaggedAgoMs: 5 * H, level: 'medium', percent: 4 });
  const r = gnssReason(b);
  assert.equal(r.id, 'gnss-earlier-cleared');
  assert.equal(r.severity, 'ok');
  assert.match(r.text, /5h ago/);
  assert.equal(b.verdict, 'GO');
});

test('never flagged is low even when the 24 h level is medium', () => {
  const b = run({ look: 'normal', level: 'medium', percent: 4 });
  assert.equal(gnssReason(b).id, 'gnss-low');
  assert.equal(b.verdict, 'GO');
});

test('thin and never flagged stays a caution', () => {
  const r = gnssReason(run({ look: 'sparse', coverage: 'sparse', aircraft: 3 }));
  assert.equal(r.id, 'gnss-sparse');
  assert.equal(r.severity, 'caution');
});

test('the 24 h totals are evidence, labelled as such', () => {
  const r = gnssReason(run({ look: 'recent', flaggedAgoMs: H }));
  assert.match(r.evidence, /over 24 hours/);
  assert.match(r.evidence, /indicators last seen 60m ago/);
});

test('recent flags under an hour say minutes', () => {
  const r = gnssReason(run({ look: 'recent', flaggedAgoMs: 20 * 60_000 }));
  assert.match(r.text, /20m ago/);
});

test('unknown recency falls back to the 24 h rules and says so', () => {
  const b = run({ look: null, flaggedAgoMs: undefined, level: 'high', percent: 30 });
  const r = gnssReason(b);
  assert.equal(r.id, 'gnss-high');
  assert.equal(b.verdict, 'NO-GO');
  assert.match(r.evidence, /recency unknown/);
});

test('the condition tile data carries the look', () => {
  const b = run({ look: 'earlier-unseen', flaggedAgoMs: 5 * H });
  assert.equal(b.conditions.gnss.look, 'earlier-unseen');
  assert.equal(b.conditions.gnss.flaggedAgoMs, 5 * H);
});

// Issue 56: only a high 24 h share (the map's top tier) flagged in the last
// 3 h follows the profile's gnssHigh.
test('flagged within 3 h at a high 24 h share follows the profile: NO-GO, or CAUTION without GNSS', () => {
  for (const [aircraft, severity, verdict] of [
    [null, 'no-go', 'NO-GO'],
    ['small-quad', 'no-go', 'NO-GO'],
    ['fpv', 'caution', 'CAUTION'],
  ]) {
    const b = run({ look: 'recent', flaggedAgoMs: H, level: 'high', percent: 30 }, { aircraft });
    const r = gnssReason(b);
    assert.equal(r.id, 'gnss-recent-high');
    assert.equal(r.severity, severity);
    assert.equal(b.verdict, verdict);
    assert.match(r.text, /over 20% of aircraft/);
    assert.match(r.text, /does not show the cause/i);
  }
  const fpv = gnssReason(run({ look: 'recent', flaggedAgoMs: H, level: 'high', percent: 30 }, { aircraft: 'fpv' }));
  assert.match(fpv.text, /caution, not a stop/);
});

test('the recent-high reason is Hebrew in Hebrew mode, with and without GNSS', () => {
  setLocale('he');
  try {
    for (const aircraft of [null, 'fpv']) {
      const { text } = gnssReason(run({ look: 'recent', flaggedAgoMs: H, level: 'high', percent: 30 }, { aircraft }));
      assert.match(text, /מדדי הפרעה גבוהים/);
      // Only GNSS may stay in Latin letters.
      assert.doesNotMatch(text.replaceAll('GNSS', ''), /High interference|can fly|flagged|\{/);
      assert.equal(text.includes('זהירות, לא עצירה'), aircraft === 'fpv');
    }
    for (const level of ['medium', 'low']) {
      const { text } = gnssReason(run({ look: 'recent', flaggedAgoMs: H, level, percent: level === 'medium' ? 15 : 3 }));
      assert.doesNotMatch(text, /[A-Za-z{]/, level);
    }
  } finally {
    setLocale('en');
  }
});

test('flagged within 3 h at a medium 24 h share is a caution', () => {
  const b = run({ look: 'recent', flaggedAgoMs: H, level: 'medium', percent: 15 });
  assert.equal(gnssReason(b).id, 'gnss-recent-medium');
  assert.equal(gnssReason(b).severity, 'caution');
  assert.match(gnssReason(b).text, /10 to 20% of aircraft/);
  assert.equal(b.verdict, 'CAUTION');
});

test('a high 24 h share never overrides a look that is not recent', () => {
  for (const look of ['earlier-cleared', 'earlier-unseen', 'normal']) {
    const b = run({ look, flaggedAgoMs: look === 'normal' ? null : 5 * H, level: 'high', percent: 30 });
    assert.notEqual(b.verdict, 'NO-GO', look);
  }
});

test('the condition tile data carries the share level, and no per-hour level', () => {
  const b = run({ look: 'recent', flaggedAgoMs: H, level: 'high', percent: 30 });
  assert.equal(b.conditions.gnss.level, 'high');
  assert.equal('recentLevel' in b.conditions.gnss, false);
});
