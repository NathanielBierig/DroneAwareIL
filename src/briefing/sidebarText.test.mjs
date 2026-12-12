import assert from 'node:assert/strict';
import test from 'node:test';
import { advisorySummary, checksFine, freshnessText, pinnedText, zoneSummary } from './sidebarText.js';

const zone = (inside) => ({ inside });

test('the pinned bar reads "Caution · Tel Aviv"', () => {
  assert.equal(pinnedText('CAUTION', 'Tel Aviv'), 'Caution · Tel Aviv');
  assert.equal(pinnedText('NO-GO', 'Haifa'), 'No-go · Haifa');
  assert.equal(pinnedText('NO DATA', 'Eilat'), 'No data · Eilat');
});

test('passed checks: "1 check fine", "4 checks fine"', () => {
  assert.equal(checksFine(1), '1 check fine');
  assert.equal(checksFine(4), '4 checks fine');
});

test('zone toggle titles stand on their own and never read as clear', () => {
  assert.equal(zoneSummary({ status: 'inside', zones: [zone(true), zone(true), zone(false)] }), "You're inside 2 zones: check before flying");
  assert.equal(zoneSummary({ status: 'near', zones: [zone(false)] }), '1 zone within 2 km: check before flying');
  assert.match(zoneSummary({ status: 'none', zones: [] }), /not the same as clear/);
  assert.match(zoneSummary({ status: 'unavailable', zones: [] }), /unavailable/);
  assert.match(zoneSummary({ status: 'no-data', zones: [] }), /No zone data/);
  assert.match(zoneSummary({ status: 'no-data', zones: [zone(false)] }), /No full zone data here/);
});

test('advisory toggle title: count, latest title and age; unavailable when empty', () => {
  assert.equal(
    advisorySummary(5, { title: 'EASA note', ageLabel: 'published 26 days ago' }),
    '5 published advisories, latest: EASA note, 26 days ago',
  );
  assert.match(advisorySummary(0, null), /unavailable/);
});

test('"Data as of": each part says its age, or unavailable, never blank', () => {
  const now = Date.parse('2026-12-12T10:00:00Z');
  assert.equal(
    freshnessText({ now, weatherObservedAt: now - 20 * 60_000, station: 'LLBG', gnssAgeMs: 3 * 60_000, advisoriesChecked: '2026-12-01' }),
    'Data as of: weather 20m ago (LLBG), GNSS 3m ago, advisories checked 2026-12-01.',
  );
  assert.equal(
    freshnessText({ now, weatherObservedAt: null, gnssAgeMs: NaN, advisoriesChecked: null }),
    'Data as of: weather unavailable, GNSS unavailable, advisories unavailable.',
  );
});
