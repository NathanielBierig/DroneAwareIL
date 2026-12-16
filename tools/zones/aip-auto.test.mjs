import assert from 'node:assert/strict';
import test from 'node:test';
import { airacDistance, recordCheck, shouldCheck, updateTexts } from './aip-auto.mjs';
import { AIP_LICENCE, aipChanges, applyAipEdition } from './aipSplice.mjs';
import { nextIssues, parseAipDate } from './fetch-aip-areas.mjs';

const status = {
  edition: { amendment: 'AIRAC AMDT 002/2026', effectiveDate: '2026-11-26' },
  lastCheck: '2026-12-16',
  published: { amendment: 'AIRAC AMDT 002/2026', effectiveDate: '2026-11-26' },
  nextIssues: [],
};

test('AIRAC dates are 28 days apart from 2026-11-26, both ways, across the year end', () => {
  for (const day of ['2026-11-26', '2026-12-24', '2027-01-21', '2025-10-02', '2026-08-06']) assert.equal(airacDistance(day), 0, day);
  assert.equal(airacDistance('2026-12-21'), 3);
  assert.equal(airacDistance('2026-12-27'), 3);
  assert.equal(airacDistance('2026-12-10'), 14);
});

test('the daily run reads the index only when it is worth it', () => {
  assert.equal(shouldCheck(status, '2026-12-17').run, false, 'a quiet day');
  assert.equal(shouldCheck(status, '2026-12-21').run, true, '3 days before an AIRAC date');
  assert.equal(shouldCheck(status, '2026-12-27').run, true, '3 days after');
  assert.equal(shouldCheck(status, '2026-12-28').run, false);
  assert.equal(shouldCheck({ ...status, nextIssues: [{ effectiveDate: '2027-02-18' }] }, '2027-01-05').run, true);
  const pending = { ...status, published: { amendment: 'x', effectiveDate: '2027-01-21' } };
  assert.equal(shouldCheck(pending, '2027-02-05').run, true, 'retry a newer edition that did not go in');
  assert.equal(shouldCheck(status, '2026-12-30').run, true, '14 days since the last good check');
});

test('a good check is written only when something changed or the date is 14 days old (no daily commits)', () => {
  const same = { published: status.published, issues: [] };
  assert.equal(recordCheck(status, same, '2026-12-24').changed, false);
  assert.equal(recordCheck(status, same, '2026-12-30').changed, true);
  const announced = { published: status.published, issues: [{ effectiveDate: '2027-02-18', amendment: 'AIRAC AMDT 001/2027' }] };
  const r = recordCheck(status, announced, '2026-12-24');
  assert.equal(r.changed, true);
  assert.equal(r.status.lastCheck, '2026-12-24');
  assert.deepEqual(r.status.edition, status.edition, 'the shipped edition is not touched by a check');
});

test('eAIP dates and the Next Issues table: NIL, a listed edition, and a missing section', () => {
  assert.equal(parseAipDate('24 DEC 2026'), '2026-12-24');
  assert.equal(parseAipDate('06 AUG 2026'), '2026-08-06');
  assert.equal(parseAipDate('NIL'), null);
  const page = (rows) =>
    `<h2>Currently Effective Issue</h2><table></table><h2>Next Issues</h2><table><tbody><tr><th>Effective date</th></tr>${rows}</tbody></table><h2>Expired Issues (Archives)</h2><table><tr><td>06 AUG 2026</td><td>AIRAC AMDT 1/2026</td></tr></table>`;
  assert.deepEqual(nextIssues(page('<tr><td class="red">NIL</td><td>NIL</td><td>NIL</a><br></td>')), []);
  assert.deepEqual(
    nextIssues(page('<tr><td class="green"><a href="x">18 FEB 2027</td><td>AIRAC AMDT 001/2027</td><td>text</a></td></tr>')),
    [{ effectiveDate: '2027-02-18', amendment: 'AIRAC AMDT 001/2027' }],
  );
  assert.equal(nextIssues('<h2>Something else</h2>'), null);
});

const square = (x, y, s = 0.1) => ({ type: 'Polygon', coordinates: [[[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]]] });
const aipArea = (id, geometry, extra = {}) => ({
  type: 'Feature',
  id: `aip:${id}`,
  properties: { NAME: `Restricted area ${id} (AIP Israel)`, TYPE_CODE: 'C', AIP_ID: id, CONT_AGENT: 'Source: AIP', STATE: 'IL', ...extra },
  geometry,
});
const shipped = () => ({
  source: 'OurAirports; OpenAIP airspaces; AIP Israel ENR 5.1, Civil Aviation Authority of Israel, effective 2026-11-26',
  licence: `Public domain; CC BY-NC; ${AIP_LICENCE}`,
  aip: { replacedOpenAip: 5 },
  features: [
    { type: 'Feature', properties: { NAME: 'Airport', TYPE_CODE: 'D' }, geometry: square(30, 30) },
    {
      type: 'Feature',
      properties: {
        NAME: 'Danger X (OpenAIP)',
        TYPE_CODE: 'U',
        STATE: 'IL',
        CONT_AGENT: 'Source: OpenAIP (CC BY-NC 4.0), community data, not an official restriction. This area is not in the current AIP Israel ENR 5.1 (edition effective 2026-11-26); ... As of 2026-11-24.',
      },
      geometry: square(35, 32),
    },
    {
      type: 'Feature',
      properties: { NAME: 'Danger Y (OpenAIP)', TYPE_CODE: 'U', STATE: 'IL', CONT_AGENT: 'Source: OpenAIP. As of 2026-11-24.' },
      geometry: square(34, 31),
    },
    aipArea('LLR01', square(35.5, 31.5)),
    aipArea('LLR02', square(35.5, 31)),
  ],
});

test('a splice swaps the AIP part only: old areas out, new in, source and licence named once', () => {
  const zones = shipped();
  const next = [aipArea('LLR01', square(35.5, 31.5)), aipArea('LLR03', square(35, 32))];
  const r = applyAipEdition(zones, next, { effectiveDate: '2027-01-21', amendment: 'AIRAC AMDT 001/2027' });
  const ids = zones.features.map((f) => f.properties.AIP_ID ?? f.properties.NAME);
  assert.deepEqual(ids, ['Airport', 'Danger Y (OpenAIP)', 'LLR01', 'LLR03']);
  assert.equal(r.replaced, 1, 'the orange OpenAIP shape under the new area LLR03 goes');
  assert.equal(zones.features[1].properties.TYPE_CODE, 'U', 'an orange shape without the AIP wording is not touched');
  assert.equal(zones.features[1].properties.CONT_AGENT, 'Source: OpenAIP. As of 2026-11-24.');
  assert.equal(zones.source, 'OurAirports; OpenAIP airspaces; AIP Israel ENR 5.1, Civil Aviation Authority of Israel, effective 2027-01-21');
  assert.equal(zones.licence, `Public domain; CC BY-NC; ${AIP_LICENCE}`);
  assert.equal(zones.aip.replacedOpenAip, 6);
  assert.equal(zones.aip.areas, 2);
});

test('an orange OpenAIP shape the new edition still lacks names the new edition', () => {
  const zones = shipped();
  applyAipEdition(zones, [aipArea('LLR01', square(35.5, 31.5))], { effectiveDate: '2027-01-21', amendment: null });
  const x = zones.features.find((f) => f.properties.NAME === 'Danger X (OpenAIP)');
  assert.match(x.properties.CONT_AGENT, /edition effective 2027-01-21/);
  assert.match(x.properties.CONT_AGENT, /As of 2026-11-24\./);
  assert.equal(zones.aip.openAipDemotedToUnconfirmed, 1);
});

test('changes between editions are listed by id only', () => {
  const before = shipped().features;
  const after = [
    aipArea('LLR01', square(35.5, 31.5), { UPPER_VAL: 9000 }),
    aipArea('LLR03', square(35, 32)),
    aipArea('LLR02', square(35.5, 31), { CONT_AGENT: 'a new edition line only' }),
  ];
  assert.deepEqual(aipChanges(before, after), { added: ['LLR03'], removed: [], changed: ['LLR01'] });
  assert.deepEqual(aipChanges(before, after.slice(0, 1)).removed, ['LLR02']);
});

test('the commit message and issue name the edition, the official AIP and NOTAM, and nothing else from the page', () => {
  const t = updateTexts(
    { amendment: 'AIRAC AMDT 001/2027', effectiveDate: '2027-01-21' },
    { added: ['LLR03'], removed: [], changed: ['LLR01', 'LLD5'] },
    38,
  );
  assert.equal(t.message, 'Update AIP zones to AIRAC AMDT 001/2027 (effective 2027-01-21)');
  assert.equal(t.title, 'AIP zones updated to AIRAC AMDT 001/2027 (effective 2027-01-21)');
  assert.match(t.issue, /Added: LLR03/);
  assert.match(t.issue, /Removed: none/);
  assert.match(t.issue, /Changed \(shape, limits or schedule\): LLR01, LLD5/);
  assert.match(t.issue, /snapshot of that one edition/);
  assert.match(t.issue, /https:\/\/www\.gov\.il\/en\/pages\/electronic-aip/);
  assert.match(t.issue, /Consult NOTAM/);
  assert.doesNotMatch(t.issue, /IDF|\bAF\b|\bMIL|military|training/i);
});
