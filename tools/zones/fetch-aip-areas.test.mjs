import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { currentEdition, isNewerEdition, repoEditionDate } from './fetch-aip-areas.mjs';

test('the repo edition comes from the zone file source line', () => {
  const text = JSON.stringify({
    source: 'OurAirports airports.csv; OpenAIP airspaces; AIP Israel ENR 5.1, Civil Aviation Authority of Israel, effective 2026-11-26',
  });
  assert.equal(repoEditionDate(text), '2026-11-26');
  assert.equal(repoEditionDate(JSON.stringify({ source: 'OurAirports, as of 2026-11-22' })), null);
});

test('the shipped zone file names its AIP edition', () => {
  const text = readFileSync(new URL('../../src/data/zones/regional-zones.geojson', import.meta.url), 'utf8');
  assert.match(repoEditionDate(text) ?? '', /^\d{4}-\d{2}-\d{2}$/);
});

test('only a later published date counts as a newer edition', () => {
  assert.equal(isNewerEdition('2026-12-24', '2026-11-26'), true);
  assert.equal(isNewerEdition('2026-11-26', '2026-11-26'), false);
  assert.equal(isNewerEdition('2026-10-29', '2026-11-26'), false);
  assert.equal(isNewerEdition('2026-12-24', null), true, 'an unknown repo edition is reported');
});

test('the index page gives the currently effective edition', () => {
  const html =
    '<h2>Currently Effective Issue</h2><a href="2026-11-26-AIRAC/html/index.html">26 NOV 2026</a> AIRAC AMDT 002/2026';
  const edition = currentEdition(html);
  assert.equal(edition.date, '2026-11-26');
  assert.equal(edition.amendment, 'AIRAC AMDT 002/2026');
  assert.equal(currentEdition('<p>nothing here</p>'), null);
});
