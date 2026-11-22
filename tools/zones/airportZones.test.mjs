import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AIRPORT_BUFFER_KM,
  buildZoneFeatures,
  circlePolygon,
  parseCsv,
  selectAirports,
} from './airportZones.mjs';

const BBOX = { south: 29, north: 35.5, west: 32, east: 37.5 };
const HEADER =
  'id,ident,type,name,latitude_deg,longitude_deg,elevation_ft,continent,iso_country,iso_region,municipality,scheduled_service,icao_code,iata_code,gps_code,local_code';
const row = (over = {}) => {
  const r = {
    id: '1', ident: 'LLBG', type: 'large_airport', name: 'Ben Gurion International Airport',
    latitude_deg: '32.0114', longitude_deg: '34.8867', elevation_ft: '135', continent: 'AS',
    iso_country: 'IL', iso_region: 'IL-M', municipality: 'Tel Aviv', scheduled_service: 'yes',
    icao_code: 'LLBG', iata_code: 'TLV', gps_code: 'LLBG', local_code: '', ...over,
  };
  return Object.values(r).map((v) => (/[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',');
};
const csv = (...rows) => [HEADER, ...rows].join('\n');

test('parseCsv reads quoted fields, escaped quotes and commas inside quotes', () => {
  const [a] = parseCsv(csv(row({ name: 'Ben "Gurion", Intl' })));
  assert.equal(a.name, 'Ben "Gurion", Intl');
  assert.equal(a.ident, 'LLBG');
});

test('parseCsv handles CRLF and a missing final newline', () => {
  const rows = parseCsv(csv(row(), row({ ident: 'LLHA' })).replace(/\n/g, '\r\n'));
  assert.deepEqual(rows.map((r) => r.ident), ['LLBG', 'LLHA']);
});

test('selectAirports keeps scheduled civil airports inside the region', () => {
  const rows = parseCsv(csv(
    row(),
    row({ ident: 'LCLK', name: 'Larnaca International Airport', latitude_deg: '34.875', longitude_deg: '33.625', iso_country: 'CY' }),
  ));
  assert.deepEqual(selectAirports(rows, BBOX).map((r) => r.ident), ['LLBG', 'LCLK']);
});

test('selectAirports drops unscheduled, out of region, closed and heliport entries', () => {
  const rows = parseCsv(csv(
    row({ ident: 'AAAA', scheduled_service: 'no' }),
    row({ ident: 'BBBB', latitude_deg: '40.0' }),
    row({ ident: 'CCCC', type: 'closed' }),
    row({ ident: 'DDDD', type: 'heliport' }),
    row({ ident: 'EEEE', latitude_deg: 'x' }),
    row({ ident: 'LLER', type: 'medium_airport' }),
  ));
  assert.deepEqual(selectAirports(rows, BBOX).map((r) => r.ident), ['LLER']);
});

test('selectAirports leaves out anything named like a military base', () => {
  const rows = parseCsv(csv(
    row({ ident: 'MIL1', name: 'Example Air Base' }),
    row({ ident: 'MIL2', name: 'Example Military Airfield' }),
    row({ ident: 'MIL3', name: 'Example AFB' }),
    row({ ident: 'LLHA', name: 'Haifa International Airport' }),
  ));
  assert.deepEqual(selectAirports(rows, BBOX).map((r) => r.ident), ['LLHA']);
});

test('circlePolygon is a closed ring about the right radius, counterclockwise', () => {
  const ring = circlePolygon(32, 35, 5, 48);
  assert.equal(ring.length, 49);
  assert.deepEqual(ring[0], ring[48]);
  const R = 6371;
  const rad = Math.PI / 180;
  for (const [lon, lat] of ring) {
    const a = Math.sin(((lat - 32) * rad) / 2) ** 2 +
      Math.cos(32 * rad) * Math.cos(lat * rad) * Math.sin(((lon - 35) * rad) / 2) ** 2;
    const km = 2 * R * Math.asin(Math.sqrt(a));
    assert.ok(Math.abs(km - 5) < 0.05, `radius ${km}`);
  }
  let area = 0;
  for (let i = 0; i < ring.length - 1; i += 1)
    area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  assert.ok(area > 0, 'counterclockwise');
});

test('zone features are unconfirmed (U), sourced, dated and say they are indicative', () => {
  const airports = selectAirports(parseCsv(csv(row())), BBOX);
  const { features } = buildZoneFeatures(airports, { asOf: '2026-11-22' });
  assert.equal(features.length, 1);
  const f = features[0];
  assert.equal(f.id, 'ourairports:LLBG');
  assert.equal(f.properties.TYPE_CODE, 'U');
  assert.match(f.properties.NAME, /Ben Gurion/);
  assert.match(f.properties.CONT_AGENT, /OurAirports/);
  assert.match(f.properties.CONT_AGENT, /public domain/);
  assert.match(f.properties.CONT_AGENT, /indicative/i);
  assert.match(f.properties.CONT_AGENT, /not an official restriction/);
  assert.match(f.properties.CONT_AGENT, /2026-11-22/);
  assert.equal(f.properties.CITY, 'Tel Aviv');
  assert.equal(f.properties.STATE, 'IL');
  assert.equal(f.geometry.type, 'Polygon');
});

test('the file carries its source, licence and as_of at the top', () => {
  const out = buildZoneFeatures([], { asOf: '2026-11-22' });
  assert.equal(out.as_of, '2026-11-22');
  assert.match(out.source, /OurAirports/);
  assert.match(out.licence, /public domain/i);
  assert.equal(out.type, 'FeatureCollection');
  assert.equal(AIRPORT_BUFFER_KM, 5);
});

test('no altitude is invented', () => {
  const airports = selectAirports(parseCsv(csv(row())), BBOX);
  const p = buildZoneFeatures(airports, { asOf: '2026-11-22' }).features[0].properties;
  for (const k of ['LOWER_VAL', 'UPPER_VAL', 'LOWER_CODE', 'UPPER_CODE']) assert.equal(p[k], undefined, k);
});
