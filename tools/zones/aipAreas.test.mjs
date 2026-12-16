import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  aipFeatures,
  arcPoints,
  editionOf,
  parseDms,
  parseEnr51,
  parseLateralLimit,
  parseVerticalLimits,
  ringProblem,
  scheduleFromRemarks,
} from './aipAreas.mjs';
import { overlapRatio } from './overlap.mjs';

const KM = 111.195; // km per degree of latitude
const hav = (a, b) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b[1] - a[1]) * r) / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(((b[0] - a[0]) * r) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h));
};
const bearingOf = (c, p) => {
  const r = Math.PI / 180;
  const y = Math.sin((p[0] - c[0]) * r) * Math.cos(p[1] * r);
  const x = Math.cos(c[1] * r) * Math.sin(p[1] * r) - Math.sin(c[1] * r) * Math.cos(p[1] * r) * Math.cos((p[0] - c[0]) * r);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
};

test('coordinates: degrees, minutes, seconds, with hemisphere', () => {
  assert.ok(Math.abs(parseDms('325141N') - (32 + 51 / 60 + 41 / 3600)) < 1e-9);
  assert.ok(Math.abs(parseDms('0350521E') - (35 + 5 / 60 + 21 / 3600)) < 1e-9);
  assert.ok(parseDms('0345311W') < 0 && parseDms('325141S') < 0);
  assert.equal(parseDms('hello'), null);
});

test('a plain polygon becomes a closed ring in lon, lat order', () => {
  const { ring, warnings } = parseLateralLimit('325141N 0350521E - 325125N 0350501E - 325126N 0350344E - 325141N 0350521E');
  assert.equal(ring.length, 4);
  assert.deepEqual(ring[0], ring[3]);
  assert.ok(ring[0][0] > 35 && ring[0][1] > 32, 'lon first, then lat');
  assert.deepEqual(warnings, []);
});

test('a circle in KM and in NM has the stated radius all round', () => {
  for (const [text, km] of [
    ['A circle radius 1.00 KM centered on 322813N 0345311E', 1],
    ['A circle radius 6 KM centered on 314704N 0351234E', 6],
    ['A circle radius 3 NM centered on 314704N 0351234E', 5.556],
  ]) {
    const { ring } = parseLateralLimit(text);
    const centre = [parseDms(text.match(/(\d{7}E)/)[1]), parseDms(text.match(/(\d{6}N)/)[1])];
    assert.equal(ring.length, 73);
    assert.deepEqual(ring[0], ring[72]);
    for (const p of ring) assert.ok(Math.abs(hav(centre, p) - km) < km * 0.01, `${text}: ${hav(centre, p)}`);
  }
});

test('a clockwise arc runs the short way round, a counter-clockwise one the other way', () => {
  const centre = { lat: 32, lon: 35 };
  const north = { lat: 32.09, lon: 35 }; // about 10 km north
  const east = { lat: 32, lon: 35.1063 }; // about 10 km east
  const cw = arcPoints(centre, north, east, true);
  const ccw = arcPoints(centre, north, east, false);
  const mid = (pts) => pts[Math.floor(pts.length / 2)];
  const c = [35, 32];
  assert.ok(Math.abs(bearingOf(c, [mid(cw).lon, mid(cw).lat]) - 45) < 3, 'clockwise from north to east passes north-east');
  assert.ok(Math.abs(bearingOf(c, [mid(ccw).lon, mid(ccw).lat]) - 225) < 3, 'counter-clockwise goes the long way, through south-west');
  for (const p of [...cw, ...ccw]) assert.ok(Math.abs(hav(c, [p.lon, p.lat]) - 10) < 0.2, 'stays on the circle');
});

test('an arc in a polygon is drawn between its two endpoints, in the stated direction', () => {
  const text =
    '320000N 0350000E - 320000N 0351000E then a counter-clockwise arc radius 9.4 KM centered on 320000N 0350500E - 320000N 0350000E';
  // centre 0.0833 deg east of the first point, about 7.9 km: the stated radius is wrong on purpose
  const { ring, warnings } = parseLateralLimit(text);
  assert.ok(ring.length > 20, 'the arc adds points');
  assert.deepEqual(ring[0], ring[ring.length - 1]);
  assert.ok(warnings.some((w) => /differs from the real/.test(w)), 'a wrong stated radius is reported, and the real distances are used');
});

test('a 47 NM arc stays smooth (points under 5 km apart)', () => {
  const centre = { lat: 32.0141, lon: 34.8756 };
  const a = { lat: 32.0141 + 47 * 1.852 / KM, lon: 34.8756 };
  const b = { lat: 32.0141, lon: 34.8756 + (47 * 1.852) / (KM * Math.cos((32.0141 * Math.PI) / 180)) };
  const pts = [a, ...arcPoints(centre, a, b, true), b];
  for (let i = 1; i < pts.length; i++) assert.ok(hav([pts[i - 1].lon, pts[i - 1].lat], [pts[i].lon, pts[i].lat]) < 5, `gap ${i}`);
});

test('text that is not a coordinate list is refused, not guessed', () => {
  assert.equal(parseLateralLimit('the whole FIR').ring, null);
  assert.equal(parseLateralLimit('325141N 0350521E - 325125N 0350501E').ring, null, 'two points are not an area');
});

test('vertical limits: every written form on the page', () => {
  const cases = [
    ['3000 FT ALT /0 FT', 3000, 'FT', 'MSL', 0, 'FT', 'SFC'],
    ['FL 999 /0 FT', 999, 'FL', 'STD', 0, 'FT', 'SFC'],
    ['40000 FT ALT /7000 FT ALT', 40000, 'FT', 'MSL', 7000, 'FT', 'MSL'],
    ['FL 400 /5000 FT ALT', 400, 'FL', 'STD', 5000, 'FT', 'MSL'],
    ['12000 FT ALT /0 FT ALT', 12000, 'FT', 'MSL', 0, 'FT', 'SFC'],
    ['3000 FT ALT 0 FT/', 3000, 'FT', 'MSL', 0, 'FT', 'SFC'], // LLP04: written the other way round
    ['0 FT / 3000 FT ALT', 3000, 'FT', 'MSL', 0, 'FT', 'SFC'],
  ];
  for (const [text, uv, uu, uc, lv, lu, lc] of cases) {
    const v = parseVerticalLimits(text);
    assert.deepEqual(
      [v.UPPER_VAL, v.UPPER_UOM, v.UPPER_CODE, v.LOWER_VAL, v.LOWER_UOM, v.LOWER_CODE],
      [uv, uu, uc, lv, lu, lc],
      text,
    );
  }
  assert.equal(parseVerticalLimits('NIL'), null);
});

test('remarks keep only the schedule; activity codes and anything naming forces are dropped', () => {
  const lines = [
    'TRG',
    'MIL',
    'Sun 06:15 (UTCW) - Fri 10:30 (UTCW)',
    'IDF/AF Training Areas',
    'Except holiday eve 10:30 (09:30) until day after holidat 06:15 (05:15)',
    'H24',
    'Activated by NOTAM',
    '"Habonim" parachuting area.',
    'FIRE',
    'MILOPS',
  ];
  assert.deepEqual(scheduleFromRemarks(lines), [
    'Sun 06:15 (UTCW) - Fri 10:30 (UTCW)',
    'Except holiday eve 10:30 (09:30) until day after holidat 06:15 (05:15)',
    'H24',
    'Activated by NOTAM',
  ]);
  assert.deepEqual(scheduleFromRemarks(['Sun 04:00 (UTCW) - Thu 19:00 IDF']), [], 'a schedule line that names forces goes too');
});

const row = (id, lateral, vertical, remarks) =>
  `<tr><td><p class="Cell-body">${id}</p><p class="Cell-body">${lateral}</p></td><td>${vertical}</td><td><p class="Cell-body">${remarks}</p></td></tr>`;
const page = `<html><head><title>AIP for ISRAEL(section ENR-5.1)valid from 26 NOV 2026</title>
<meta name="EM.effectiveDateStart" content="2026-11-26"></head><body>
<h4>1.   PROHIBITED AREAS</h4><table><tbody>
${row('LLP01', '325141N 0350521E - 325125N 0350501E - 325126N 0350344E - 325141N 0350521E', '3000 FT ALT <span>/</span>0 FT', 'H24')}
${row('LLP01', '325141N 0350521E - 325125N 0350501E - 325126N 0350344E - 325141N 0350521E', '3000 FT ALT <span>/</span>0 FT', 'H24')}
${row('LLP07', '<ins class="AmdtInsertedAIRAC">A circle radius 1.00 KM centered on 322813N 0345311E</ins><del class="AmdtDeletedAIRAC">A circle radius 9 KM centered on 322813N 0345311E</del>', '2000 FT ALT /0 FT', 'H24')}
</tbody></table>
<h4>2.   RESTRICTED AREAS</h4><table><tbody>
${row('LLR20', '323954N 0345731E - 323900N 0345600E - 323756N 0345722E - 323954N 0345731E', '12000 FT ALT /0 FT', 'PARACHUTE<br>H24<br>IDF/AF Training Areas')}
<tr><td>LLR99 not a coordinate list</td><td>3000 FT ALT /0 FT</td><td>H24</td></tr>
</tbody></table>
<h4>3.   DANGER AREAS</h4><table><tbody><tr><td>NIL</td></tr></tbody></table>
</body></html>`;

test('the page: categories by heading, duplicates dropped once, deleted text ignored, unreadable rows reported, NIL is nothing', () => {
  const r = parseEnr51(page);
  assert.deepEqual(r.areas.map((a) => [a.id, a.category]), [['LLP01', 'prohibited'], ['LLP07', 'prohibited'], ['LLR20', 'restricted']]);
  assert.deepEqual(r.duplicates, ['LLP01']);
  assert.deepEqual(r.skipped.map((s) => s.id), ['LLR99'], 'an id with unreadable limits is reported, not drawn');
  assert.match(r.skipped[0].why, /cannot read/);
  const circle = r.areas.find((a) => a.id === 'LLP07').ring;
  assert.ok(Math.abs(hav([34 + 53 / 60 + 11 / 3600, 32 + 28 / 60 + 13 / 3600], circle[0]) - 1) < 0.02, 'the 1 km circle in force, not the deleted 9 km one');
  assert.deepEqual(r.areas.find((a) => a.id === 'LLR20').schedule, ['H24'], 'free text about forces is not kept');
  assert.equal(parseEnr51(page.replace(/<h4>3[\s\S]*<\/table>/, '<h4>3.   DANGER AREAS</h4><table><tbody><tr><td>NIL</td></tr></tbody></table>')).areas.every((a) => a.category !== 'danger'), true);
});

test('an area whose limits cannot be read is skipped with a reason, not drawn', () => {
  const bad = page.replace('3000 FT ALT <span>/</span>0 FT', 'see chart');
  const r = parseEnr51(bad);
  assert.ok(r.skipped.some((s) => s.id === 'LLP01' && /vertical/.test(s.why)));
});

test('the edition comes from the page metadata', () => {
  assert.equal(editionOf(page).effectiveDate, '2026-11-26');
});

test('features: red official type, id-only name, the source line the CAA asked for, no forces, polygon geometry', () => {
  const features = aipFeatures(parseEnr51(page).areas, { effectiveDate: '2026-11-26', amendment: 'AIRAC AMDT 002/2026' });
  const f = features.find((x) => x.properties.AIP_ID === 'LLR20');
  assert.equal(f.properties.NAME, 'Restricted area LLR20 (AIP Israel)');
  assert.equal(f.properties.TYPE_CODE, 'C');
  assert.equal(f.properties.CATEGORY, 'restricted');
  assert.equal(f.id, 'aip:LLR20', 'the layer drops features without an id');
  assert.equal(f.properties.TIMESOFUSE, 'H24');
  assert.equal(f.geometry.type, 'Polygon');
  const note = f.properties.CONT_AGENT;
  assert.match(note, /AIP Israel ENR 5\.1/);
  assert.match(note, /AIRAC AMDT 002\/2026/);
  assert.match(note, /effective 2026-11-26/);
  assert.match(note, /most up-to-date information is in the official AIP at https:\/\/www\.gov\.il\/en\/pages\/electronic-aip/);
  assert.match(note, /Consult NOTAM/);
  assert.match(note, /snapshot of that one edition/);
  assert.doesNotMatch(JSON.stringify(features), /IDF|\bAF\b|\bMIL|military/i);
});

test('rings: closed, real area, inside the region', () => {
  const region = { south: 29.3, north: 33.5, west: 33, east: 36.8 };
  const square = [[35, 32], [35.1, 32], [35.1, 32.1], [35, 32.1], [35, 32]];
  assert.equal(ringProblem(square, region), null);
  assert.match(ringProblem(square.slice(0, 4), region), /fewer than 4|not closed/);
  assert.match(ringProblem([[35, 32], [35.1, 32], [35.2, 32], [35, 32]], region), /zero area/);
  assert.match(ringProblem([[50, 32], [50.1, 32], [50.1, 32.1], [50, 32]], region), /outside the region/);
});

test('overlap: the same shape is 1, a shifted one is partial, far apart is 0', () => {
  const sq = (x, y, s) => [[[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]]];
  assert.ok(overlapRatio(sq(0, 0, 1), sq(0, 0, 1)) > 0.99);
  assert.ok(Math.abs(overlapRatio(sq(0, 0, 1), sq(0.5, 0, 1)) - 1 / 3) < 0.05);
  assert.equal(overlapRatio(sq(0, 0, 1), sq(5, 5, 1)), 0);
});

// The page fetch-aip-areas.mjs saved last (AIP_DIR; the daily workflow sets it
// to the edition it is about to put in), else the 2026-11-26 one.
const aipDir = process.env.AIP_DIR ?? 'C:/dev/data/aip';
const savedMeta = path.join(aipDir, 'enr-5.1.meta.json');
const saved = existsSync(savedMeta)
  ? path.join(aipDir, JSON.parse(readFileSync(savedMeta, 'utf8')).file)
  : 'C:/dev/data/aip/ENR-5.1-2026-11-26.html';
test('the real saved edition: every area reads, every ring is usable, nothing names forces', { skip: !existsSync(saved) }, () => {
  const html = readFileSync(saved, 'utf8');
  const r = parseEnr51(html);
  assert.ok(r.areas.length >= 30, `${r.areas.length} areas`);
  assert.deepEqual(r.skipped, []);
  const region = { south: 29.3, north: 33.5, west: 33, east: 36.8 };
  for (const a of r.areas) assert.equal(ringProblem(a.ring, region), null, a.id);
  const text = JSON.stringify(aipFeatures(r.areas, { effectiveDate: '2026-11-26', amendment: null }));
  assert.doesNotMatch(text.replace(/Civil Aviation|Active/g, ''), /IDF|\bAF\b|\bMIL|military/i);
});
