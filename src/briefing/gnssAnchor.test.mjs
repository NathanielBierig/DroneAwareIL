import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { GNSS_BRIEF_ANCHOR } from './inputs.js';
import { GNSS_POLL_ANCHOR } from '../../server/providers/gnssIntegrity.js';

test('the brief reads GNSS at the poller anchor, so any spot hits the shared cache', () => {
  // A read at the clicked spot needed a fresh upstream call, which the per-visitor
  // limit refused, so the brief said "feed unavailable" (UX review 2026-12-13).
  assert.deepEqual({ ...GNSS_BRIEF_ANCHOR }, { ...GNSS_POLL_ANCHOR });
  const page = readFileSync(new URL('./page.js', import.meta.url), 'utf8');
  assert.match(page, /GNSS_BRIEF_ANCHOR\.lat/);
  assert.doesNotMatch(page, /gnss-integrity\?lat=\$\{lat\}/);
});

test('the brief marks a spot outside the core area for the GNSS reason', () => {
  const page = readFileSync(new URL('./page.js', import.meta.url), 'utf8');
  assert.match(page, /outsideCore: !inZoneDataCoverage\(lat, lon\)/);
});
