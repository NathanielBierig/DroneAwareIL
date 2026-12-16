import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  AIP_EDITION,
  AIP_URL,
  editionLine,
  aipMayBeOutdated,
  editionDateFrom,
  newerEditionNoteFor,
  nextAiracDate,
} from './aipEdition.js';

const SOURCE =
  'Source: AIP Israel ENR 5.1, Civil Aviation Authority of Israel, AIRAC AMDT 002/2026, effective 2026-11-26. This is a snapshot of that one edition. The most up-to-date information is in the official AIP at https://www.gov.il/en/pages/electronic-aip . Consult NOTAM.';

const at = (iso) => Date.parse(iso);

test('the edition date is read from the zone source line', () => {
  assert.equal(editionDateFrom(SOURCE), '2026-11-26');
  assert.equal(editionDateFrom('Source: OpenAIP (CC BY-NC 4.0), community data'), null);
  assert.equal(editionDateFrom(null), null);
});

test('the next AIRAC date is 28 days after the effective date, across a year end', () => {
  assert.equal(nextAiracDate('2026-11-26'), '2026-12-24');
  assert.equal(nextAiracDate('2026-12-24'), '2027-01-21');
  assert.equal(nextAiracDate('not a date'), null);
  assert.equal(nextAiracDate(null), null);
});

test('the edition counts as possibly outdated only after the next AIRAC date', () => {
  assert.equal(aipMayBeOutdated('2026-11-26', at('2026-12-16T12:00:00Z')), false);
  assert.equal(aipMayBeOutdated('2026-11-26', at('2026-12-23T23:59:59Z')), false);
  assert.equal(aipMayBeOutdated('2026-11-26', at('2026-12-24T00:00:00Z')), false, 'the AIRAC day itself');
  assert.equal(aipMayBeOutdated('2026-11-26', at('2026-12-24T23:59:59Z')), false);
  assert.equal(aipMayBeOutdated('2026-11-26', at('2026-12-25T00:00:00Z')), true);
  assert.equal(aipMayBeOutdated('2026-12-24', at('2027-01-21T12:00:00Z')), false);
  assert.equal(aipMayBeOutdated('2026-12-24', at('2027-01-22T00:00:00Z')), true, 'across the year end');
});

test('no edition date, no notice and no crash', () => {
  assert.equal(aipMayBeOutdated(null, at('2030-01-01T00:00:00Z')), false);
  assert.equal(newerEditionNoteFor('Source: OurAirports', at('2030-01-01T00:00:00Z')), null);
  assert.equal(newerEditionNoteFor(undefined, at('2030-01-01T00:00:00Z')), null);
});

test('the notice names the official AIP and its link', () => {
  assert.equal(newerEditionNoteFor(SOURCE, at('2026-12-16T00:00:00Z')), null);
  assert.equal(
    newerEditionNoteFor(SOURCE, at('2026-12-25T00:00:00Z')),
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
});

test('the edition line names the amendment and the date, and points to the official AIP', () => {
  const line = editionLine();
  assert.match(line, /AIRAC AMDT 002\/2026/);
  assert.match(line, /2026-11-26/);
  assert.match(line, /official AIP/);
  assert.equal(AIP_URL, 'https://www.gov.il/en/pages/electronic-aip');
});
