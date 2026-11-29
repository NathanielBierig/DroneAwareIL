import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { inRegion } from '../../config/region.js';
import { normalizeDroneAirspaceSnapshot } from '../../layers/droneAirspace/records.js';
import { AIP_NOTE, zoneInfoAround, zoneSectionHtml } from '../../briefing/zoneInfo.js';

const geojson = JSON.parse(readFileSync(new URL('./regional-zones.geojson', import.meta.url), 'utf8'));
const aip = geojson.features.filter((f) => f.properties.AIP_ID);
const rows = normalizeDroneAirspaceSnapshot(geojson);
const aipRows = rows.filter((r) => /AIP Israel/.test(r.name ?? ''));

test('the shipped zones hold the official AIP areas, and every one survives the layer (a feature without an id is dropped)', () => {
  assert.ok(aip.length >= 30, `${aip.length} AIP features`);
  assert.equal(aipRows.length, aip.length, 'none lost in normalisation');
  assert.ok(aipRows.every((r) => r.stableId.startsWith('aip:')));
  assert.equal(geojson.aip.areas, aip.length);
  assert.match(geojson.aip.effectiveDate, /^\d{4}-\d{2}-\d{2}$/);
});

test('official areas are red (type C), restricted category, with readable limits and a schedule where the AIP gives one', () => {
  for (const r of aipRows) {
    assert.equal(r.typeCode, 'C');
    assert.equal(r.category, 'restricted');
    assert.ok(r.upperAltitude, `${r.name} has an upper limit`);
    assert.ok(r.lowerAltitude, `${r.name} has a lower limit`);
  }
  const llr01 = aipRows.find((r) => /LLR01/.test(r.name));
  assert.equal(llr01.lowerAltitude, '7,000 ft MSL');
  assert.equal(llr01.upperAltitude, '40,000 ft MSL');
  const llr27 = aipRows.find((r) => /LLR27/.test(r.name));
  assert.match(llr27.timesOfUse, /NOTAM/);
});

test('the Civil Aviation Authority conditions: every official zone names its edition, where the latest official source is, and NOTAM', () => {
  for (const r of aipRows) {
    assert.match(r.agency, /AIP Israel ENR 5\.1/);
    assert.match(r.agency, /effective \d{4}-\d{2}-\d{2}/);
    assert.match(r.agency, /https:\/\/www\.gov\.il\/en\/pages\/electronic-aip/);
    assert.match(r.agency, /Consult NOTAM/);
    assert.match(r.agency, /snapshot of that one edition/);
  }
});

test('red means official: in Israel and Palestine every red zone comes from the AIP, and OpenAIP-only shapes are orange and say why (owner decision 2026-11-29)', () => {
  const inCore = rows.filter((r) => ['IL', 'PS'].includes(r.state));
  for (const r of inCore.filter((x) => x.typeCode === 'C'))
    assert.match(r.name, /AIP Israel/, `${r.name} is red but not from the AIP`);
  const demoted = inCore.filter((r) => /OpenAIP/.test(r.name ?? '') && r.typeCode === 'U');
  assert.equal(demoted.length, geojson.aip.openAipDemotedToUnconfirmed);
  assert.ok(demoted.length > 0);
  for (const r of demoted) {
    assert.match(r.agency, /not an official restriction/);
    assert.match(r.agency, /not in the current AIP Israel ENR 5\.1/);
    assert.match(r.agency, /gov\.il\/en\/pages\/electronic-aip/);
  }
});

test('hard rule: nothing from the AIP names forces or military activity', () => {
  const text = JSON.stringify(aip).replace(/Civil Aviation|Active/g, '');
  assert.doesNotMatch(text, /IDF|\bAF\b|\bMIL|military|training/i);
});

test('every official area lies in or touches the coverage region', () => {
  for (const f of aip) {
    const ring = f.geometry.coordinates[0];
    assert.ok(ring.some(([lon, lat]) => inRegion(lat, lon)), `${f.properties.AIP_ID} is outside the region`);
  }
});

test('the briefing: an official zone shows when it is active and carries the CAA wording; community-only results do not claim it', () => {
  const llr27 = aipRows.find((r) => /LLR27/.test(r.name));
  const [lon, lat] = llr27.polygons[0][0][Math.floor(llr27.polygons[0][0].length / 2)];
  const html = zoneSectionHtml(zoneInfoAround(rows, lat, lon, { asOf: '2026-11-22' }));
  assert.match(html, /Official restriction/);
  assert.match(html, /Active: Activated by NOTAM/);
  assert.ok(html.includes(AIP_NOTE.replace(/&/g, '&amp;')), 'the where-is-the-latest-source note is shown');
  assert.match(html, /Consult NOTAM/);
  // A spot far from every AIP area names no AIP edition.
  const far = zoneSectionHtml(zoneInfoAround(rows.filter((r) => !/AIP Israel/.test(r.name ?? '')), 32.05, 34.78, { asOf: '2026-11-22' }));
  assert.doesNotMatch(far, /one edition of AIP Israel/);
});
