import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CIVIL_STATION_IDS,
  flightCategory,
  normalizeMetars,
  normalizeTafs,
} from './aviationWeather.js';

// A real response row from aviationweather.gov (LLBG, 2026-11-22).
const LLBG = {
  icaoId: 'LLBG',
  receiptTime: '2026-11-22T00:56:19.807Z',
  obsTime: 1795308600,
  reportTime: '2026-11-22T01:00:00.000Z',
  temp: 18,
  dewp: 13,
  wdir: 'VRB',
  wspd: 2,
  visib: '6+',
  altim: 1017,
  metarType: 'METAR',
  rawOb: 'METAR LLBG 220050Z VRB02KT 9999 FEW050 18/13 Q1017 BECMG SCT050',
  lat: 32.011,
  lon: 34.887,
  elev: 35,
  name: 'Tel Aviv/Ben Gurion Arpt, C, IL',
  cover: 'FEW',
  clouds: [{ cover: 'FEW', base: 5000 }],
  fltCat: 'VFR',
};

test('the station allowlist is civil airports only and includes Ben Gurion', () => {
  assert.ok(CIVIL_STATION_IDS.includes('LLBG'));
  assert.equal(new Set(CIVIL_STATION_IDS).size, CIVIL_STATION_IDS.length);
  for (const id of CIVIL_STATION_IDS) assert.match(id, /^[A-Z]{4}$/);
  // Akrotiri (LCRA) is a military base: never on the list.
  assert.equal(CIVIL_STATION_IDS.includes('LCRA'), false);
});

test('a real METAR row is normalized', () => {
  const [row] = normalizeMetars([LLBG]);
  assert.equal(row.icao, 'LLBG');
  assert.equal(row.name, 'Tel Aviv/Ben Gurion Arpt, C, IL');
  assert.equal(row.lat, 32.011);
  assert.equal(row.observedAt, 1795308600 * 1000);
  assert.equal(row.windKt, 2);
  assert.equal(row.windVariable, true);
  assert.equal(row.windDirDeg, null);
  assert.equal(row.gustKt, null);
  assert.equal(row.tempC, 18);
  assert.equal(row.altimeterHpa, 1017);
  assert.equal(row.flightCategory, 'VFR');
  assert.equal(row.raw.startsWith('METAR LLBG'), true);
});

test('visibility 6+ statute miles is at least 9.7 km, marked as a lower bound', () => {
  const [row] = normalizeMetars([LLBG]);
  assert.ok(Math.abs(row.visibilityM - 9656) < 2);
  assert.equal(row.visibilityAtLeast, true);
});

test('a numeric visibility is exact statute miles', () => {
  const [row] = normalizeMetars([{ ...LLBG, visib: 2 }]);
  assert.ok(Math.abs(row.visibilityM - 3219) < 2);
  assert.equal(row.visibilityAtLeast, false);
});

test('a few clouds is no ceiling; broken or overcast sets the ceiling', () => {
  assert.equal(normalizeMetars([LLBG])[0].ceilingFt, null);
  const bkn = normalizeMetars([
    { ...LLBG, clouds: [{ cover: 'FEW', base: 1000 }, { cover: 'BKN', base: 2500 }, { cover: 'OVC', base: 4000 }] },
  ]);
  assert.equal(bkn[0].ceilingFt, 2500);
});

test('a numeric wind direction and gusts are kept', () => {
  const [row] = normalizeMetars([{ ...LLBG, wdir: 270, wspd: 12, wgst: 22 }]);
  assert.equal(row.windDirDeg, 270);
  assert.equal(row.windVariable, false);
  assert.equal(row.gustKt, 22);
});

test('rows without a usable id, position or time are dropped, not guessed', () => {
  const rows = normalizeMetars([
    { ...LLBG, icaoId: undefined },
    { ...LLBG, lat: undefined },
    { ...LLBG, obsTime: undefined },
    LLBG,
  ]);
  assert.equal(rows.length, 1);
});

test('only the newest report per station is kept', () => {
  const older = { ...LLBG, obsTime: LLBG.obsTime - 1800, wspd: 9 };
  const rows = normalizeMetars([older, LLBG]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].windKt, 2);
});

test('a non-array payload is an error, not an empty success', () => {
  assert.throws(() => normalizeMetars({ error: 'x' }), /array/i);
  assert.throws(() => normalizeMetars(null), /array/i);
});

test('an empty list is valid: no station reported, which is not clear weather', () => {
  assert.deepEqual(normalizeMetars([]), []);
});

test('flight category from visibility and ceiling follows the FAA thresholds', () => {
  const SM = 1609.344;
  assert.equal(flightCategory({ visibilityM: 6 * SM, ceilingFt: null }), 'VFR');
  assert.equal(flightCategory({ visibilityM: 4 * SM, ceilingFt: 5000 }), 'MVFR');
  assert.equal(flightCategory({ visibilityM: 8 * SM, ceilingFt: 2000 }), 'MVFR');
  assert.equal(flightCategory({ visibilityM: 2 * SM, ceilingFt: 5000 }), 'IFR');
  assert.equal(flightCategory({ visibilityM: 8 * SM, ceilingFt: 800 }), 'IFR');
  assert.equal(flightCategory({ visibilityM: 0.5 * SM, ceilingFt: 5000 }), 'LIFR');
  assert.equal(flightCategory({ visibilityM: 8 * SM, ceilingFt: 300 }), 'LIFR');
});

test('flight category is unknown when visibility is unknown', () => {
  assert.equal(flightCategory({ visibilityM: null, ceilingFt: 5000 }), null);
});

test('the feed category is used when present, computed otherwise', () => {
  assert.equal(normalizeMetars([{ ...LLBG, fltCat: 'IFR' }])[0].flightCategory, 'IFR');
  assert.equal(normalizeMetars([{ ...LLBG, fltCat: undefined }])[0].flightCategory, 'VFR');
});

// A real TAF row shape from aviationweather.gov (Larnaca, 2026-11-22), trimmed.
const TAF = {
  icaoId: 'LCLK',
  issueTime: '2026-11-22T05:30:00.000Z',
  validTimeFrom: 1795327200,
  validTimeTo: 1795413600,
  rawTAF: 'TAF LCLK 220530Z 2206/2306 31008KT 9999 FEW025 BECMG 2208/2210 20013KT',
  lat: 34.874,
  lon: 33.617,
  name: 'Larnaca Intl',
  fcsts: [
    { timeFrom: 1795327200, timeTo: 1795334400, timeBec: null, fcstChange: null, probability: null,
      wdir: 310, wspd: 8, wgst: null, visib: '6+', wxString: null, clouds: [{ cover: 'FEW', base: 2500 }] },
    { timeFrom: 1795334400, timeTo: 1795348800, timeBec: 1795341600, fcstChange: 'BECMG', probability: null,
      wdir: 'VRB', wspd: 13, wgst: 25, visib: 3.73, wxString: 'RA', clouds: [{ cover: 'BKN', base: 800 }] },
    { timeFrom: 1795348800, timeTo: 1795413600, timeBec: null, fcstChange: 'TEMPO', probability: 30,
      wdir: 90, wspd: 5, wgst: null, visib: null, wxString: null, clouds: [] },
  ],
};

test('a TAF row becomes a forecast with its issue and validity times', () => {
  const [t] = normalizeTafs([TAF]);
  assert.equal(t.icao, 'LCLK');
  assert.equal(t.isForecast, true, 'a TAF is always labelled a forecast');
  assert.equal(t.issuedAt, Date.parse('2026-11-22T05:30:00.000Z'));
  assert.equal(t.validFrom, 1795327200 * 1000);
  assert.equal(t.validTo, 1795413600 * 1000);
  assert.equal(t.periods.length, 3);
});

test('TAF periods carry wind, visibility, ceiling and category', () => {
  const [, p2] = normalizeTafs([TAF])[0].periods;
  assert.equal(p2.change, 'BECMG');
  assert.equal(p2.windVariable, true);
  assert.equal(p2.windDirDeg, null);
  assert.equal(p2.windKt, 13);
  assert.equal(p2.gustKt, 25);
  assert.ok(Math.abs(p2.visibilityM - 3.73 * 1609.344) < 1);
  assert.equal(p2.ceilingFt, 800);
  assert.equal(p2.flightCategory, 'IFR');
  assert.equal(p2.weather, 'RA');
});

test('unknown TAF visibility is unknown, never assumed good', () => {
  const p3 = normalizeTafs([TAF])[0].periods[2];
  assert.equal(p3.visibilityM, null);
  assert.equal(p3.flightCategory, null);
  assert.equal(p3.probability, 30);
});

test('the newest TAF per station wins and unusable rows are dropped', () => {
  const older = { ...TAF, issueTime: '2026-11-22T00:00:00.000Z', rawTAF: 'old' };
  const rows = normalizeTafs([older, TAF, { icaoId: 'XXXX' }, { ...TAF, icaoId: 'LLBG', lat: undefined }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].raw, TAF.rawTAF);
});

test('an empty TAF list is no forecasts, and a non-array is an error', () => {
  assert.deepEqual(normalizeTafs([]), []);
  assert.throws(() => normalizeTafs({}), TypeError);
});

test('a report that says nothing about the sky is not "no ceiling" (issue 110)', () => {
  const sky = (over) => normalizeMetars([{ ...LLBG, ...over }])[0].skyKnown;
  const raw = (body) => `METAR LLBG 221150Z 31008KT ${body} 22/12 Q1015`;
  assert.equal(sky({ clouds: [], cover: undefined, rawOb: undefined }), false);
  assert.equal(sky({ clouds: undefined, cover: undefined, rawOb: undefined }), false);
  assert.equal(sky({ clouds: [], cover: 'CAVOK', rawOb: raw('CAVOK') }), true);
  assert.equal(sky({ rawOb: raw('9999 FEW050') }), true);
  // No cloud group in the observation itself, whatever the remarks say.
  assert.equal(sky({ rawOb: `${raw('9999')} RMK FEW070` }), false);
  // Heights the station could not measure.
  assert.equal(
    sky({ clouds: [{ cover: 'BKN', base: null }], rawOb: raw('BKN///') }),
    false,
  );
  assert.equal(sky({ rawOb: raw('9999 FEW020 //////CB') }), false);
  // A layer of unknown amount could be broken and low.
  assert.equal(sky({ rawOb: raw('9999 FEW030 ///008') }), false);
  // An obscured sky: its vertical visibility is the ceiling, when given.
  assert.equal(sky({ clouds: [{ cover: 'OVX' }], rawOb: raw('VV///') }), false);
  const fog = normalizeMetars([
    { ...LLBG, clouds: [{ cover: 'OVX', base: 200 }], rawOb: raw('VV002') },
  ])[0];
  assert.equal(fog.ceilingFt, 200);
  assert.equal(fog.skyKnown, true);
  // The text has a broken layer the decoded list lost.
  assert.equal(sky({ rawOb: raw('BKN008') }), false);
});
