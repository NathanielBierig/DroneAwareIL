import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  AIP_EDITION,
  AIP_STATUS,
  AIP_URL,
  editionLine,
  aipMayBeOutdated,
  editionDateFrom,
  newerEditionNoteFor,
} from './aipEdition.js';

const SOURCE =
  'Source: AIP Israel ENR 5.1, Civil Aviation Authority of Israel, AIRAC AMDT 002/2026, effective 2026-11-26. This is a snapshot of that one edition. The most up-to-date information is in the official AIP at https://www.gov.il/en/pages/electronic-aip . Consult NOTAM.';

const at = (iso) => Date.parse(iso);

test('the edition date is read from the zone source line', () => {
  assert.equal(editionDateFrom(SOURCE), '2026-11-26');
  assert.equal(editionDateFrom('Source: OpenAIP (CC BY-NC 4.0), community data'), null);
  assert.equal(editionDateFrom(null), null);
});

const quiet = {
  edition: { amendment: 'AIRAC AMDT 002/2026', effectiveDate: '2026-11-26' },
  lastCheck: '2026-12-16',
  published: { amendment: 'AIRAC AMDT 002/2026', effectiveDate: '2026-11-26' },
  nextIssues: [],
};

test('no notice just because an AIRAC date passed: only real information counts (issue 54)', () => {
  // The old rule fired from 2026-12-25 whether or not a new edition existed.
  assert.equal(aipMayBeOutdated('2026-11-26', at('2026-12-25T00:00:00Z'), quiet), false);
  assert.equal(aipMayBeOutdated('2026-11-26', at('2027-01-22T00:00:00Z'), quiet), false);
  // An announced edition is not in force yet: still no notice.
  const announced = { ...quiet, nextIssues: [{ effectiveDate: '2027-01-21', amendment: 'AIRAC AMDT 001/2027' }] };
  assert.equal(aipMayBeOutdated('2026-11-26', at('2026-12-25T00:00:00Z'), announced), false);
});

test('the notice shows when a newer edition is known to be in force', () => {
  const newer = { ...quiet, published: { amendment: 'AIRAC AMDT 001/2027', effectiveDate: '2027-01-21' } };
  assert.equal(aipMayBeOutdated('2026-11-26', at('2027-01-21T12:00:00Z'), newer), true);
  assert.equal(aipMayBeOutdated('2027-01-21', at('2027-01-21T12:00:00Z'), newer), false, 'a zone already on that edition');
});

test('the notice shows when the automatic check has not succeeded for over 45 days', () => {
  assert.equal(aipMayBeOutdated('2026-11-26', at('2027-01-30T00:00:00Z'), quiet), false, '45 days');
  assert.equal(aipMayBeOutdated('2026-11-26', at('2027-01-31T00:00:01Z'), quiet), true, 'over 45 days');
  assert.equal(aipMayBeOutdated('2026-11-26', at('2026-12-16T00:00:00Z'), { ...quiet, lastCheck: null }), true);
});

test('no edition date, no notice and no crash', () => {
  assert.equal(aipMayBeOutdated(null, at('2030-01-01T00:00:00Z')), false);
  assert.equal(newerEditionNoteFor('Source: OurAirports', at('2030-01-01T00:00:00Z')), null);
  assert.equal(newerEditionNoteFor(undefined, at('2030-01-01T00:00:00Z')), null);
});

test('the notice names the official AIP and its link', () => {
  assert.equal(newerEditionNoteFor(SOURCE, at('2026-12-25T00:00:00Z'), quiet), null);
  assert.equal(
    newerEditionNoteFor(SOURCE, at('2027-03-01T00:00:00Z'), quiet),
    'A newer AIP edition may be out. Check the official AIP. https://www.gov.il/en/pages/electronic-aip',
  );
});

test('the edition named in the help is the one the zone file ships', () => {
  const zones = JSON.parse(
    readFileSync(new URL('./regional-zones.geojson', import.meta.url), 'utf8'),
  );
  assert.equal(AIP_EDITION.amendment, zones.aip.amendment);
  assert.equal(AIP_EDITION.effectiveDate, zones.aip.effectiveDate);
  assert.equal(editionDateFrom(zones.source), AIP_EDITION.effectiveDate);
  assert.deepEqual(AIP_EDITION, AIP_STATUS.edition);
  assert.match(AIP_STATUS.lastCheck, /^\d{4}-\d{2}-\d{2}$/);
});

test('the edition line names the amendment and the date, and points to the official AIP', () => {
  const line = editionLine();
  assert.ok(line.includes(AIP_EDITION.amendment));
  assert.ok(line.includes(AIP_EDITION.effectiveDate));
  assert.match(line, /official AIP/);
  assert.equal(AIP_URL, 'https://www.gov.il/en/pages/electronic-aip');
});
