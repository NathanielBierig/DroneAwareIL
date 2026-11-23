import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PRESSURE_LEVELS_HPA,
  WIND_HEIGHTS_M,
  WIND_POINTS,
  normalizeWind,
  windQueryParams,
} from './openMeteoWind.js';

// Real response shape from api.open-meteo.com (2 points, 3 hours), 2026-11-22.
const hourly = (n, base) => ({
  time: Array.from({ length: n }, (_, i) => 1795330800 + 3600 * i),
  wind_speed_10m: Array.from({ length: n }, (_, i) => base + i),
  wind_speed_80m: Array.from({ length: n }, (_, i) => base + 2 + i),
  wind_speed_120m: Array.from({ length: n }, (_, i) => base + 3 + i),
  wind_speed_180m: Array.from({ length: n }, (_, i) => base + 4 + i),
  wind_direction_10m: Array.from({ length: n }, () => 190),
  wind_direction_80m: Array.from({ length: n }, () => 200),
  wind_direction_120m: Array.from({ length: n }, () => 210),
  wind_direction_180m: Array.from({ length: n }, () => 220),
  wind_gusts_10m: Array.from({ length: n }, (_, i) => base + 5 + i),
  ...Object.fromEntries(
    [975, 950, 925, 850, 700].flatMap((hpa, k) => [
      [
        `wind_speed_${hpa}hPa`,
        Array.from({ length: n }, (_, i) => base + 10 + k + i),
      ],
      [`wind_direction_${hpa}hPa`, Array.from({ length: n }, () => 230 + k)],
      [
        `geopotential_height_${hpa}hPa`,
        Array.from({ length: n }, () => [386, 608, 835, 1555, 3176][k]),
      ],
    ]),
  ),
});
const payloadFor = (points, n = 3) =>
  points.map((p, i) => ({
    latitude: p.lat + 0.01,
    longitude: p.lon - 0.02,
    elevation: 36,
    hourly: hourly(n, 2 + i),
  }));

test('the near-ground heights are 10, 80, 120 and 180 metres', () => {
  assert.deepEqual([...WIND_HEIGHTS_M], [10, 80, 120, 180]);
});

test('higher wind comes from five pressure levels, about 350 m to 3 km up', () => {
  assert.deepEqual([...PRESSURE_LEVELS_HPA], [975, 950, 925, 850, 700]);
});

test('the points are a fixed list of civil stations with coordinates', () => {
  assert.ok(WIND_POINTS.length >= 8);
  for (const p of WIND_POINTS) {
    assert.match(p.icao, /^[A-Z]{4}$/);
    assert.ok(Number.isFinite(p.lat) && Number.isFinite(p.lon));
  }
  assert.equal(
    new Set(WIND_POINTS.map((p) => p.icao)).size,
    WIND_POINTS.length,
  );
});

test('the query asks for every height, gusts, knots and unix time, one call for all points', () => {
  const q = windQueryParams();
  assert.equal(q.latitude.split(',').length, WIND_POINTS.length);
  assert.equal(q.longitude.split(',').length, WIND_POINTS.length);
  for (const h of WIND_HEIGHTS_M) {
    assert.ok(q.hourly.includes(`wind_speed_${h}m`));
    assert.ok(q.hourly.includes(`wind_direction_${h}m`));
  }
  assert.ok(q.hourly.includes('wind_gusts_10m'));
  for (const hpa of PRESSURE_LEVELS_HPA) {
    assert.ok(q.hourly.includes(`wind_speed_${hpa}hPa`));
    assert.ok(q.hourly.includes(`wind_direction_${hpa}hPa`));
    assert.ok(q.hourly.includes(`geopotential_height_${hpa}hPa`));
  }
  assert.equal(q.wind_speed_unit, 'kn');
  assert.equal(q.timeformat, 'unixtime');
});

test('each point gets its hours, heights and 10 m gusts, always labelled a forecast', () => {
  const rows = normalizeWind(payloadFor(WIND_POINTS));
  assert.equal(rows.length, WIND_POINTS.length);
  const first = rows[0];
  assert.equal(first.icao, WIND_POINTS[0].icao);
  assert.equal(first.isForecast, true);
  assert.equal(first.hours.length, 3);
  assert.equal(first.hours[0].time, 1795330800 * 1000);
  // Pressure levels are turned into metres above the site: height minus the
  // site elevation (36 m here).
  assert.deepEqual(
    first.hours[0].heights.map((h) => h.heightM),
    [10, 80, 120, 180, 350, 572, 799, 1519, 3140],
  );
  assert.equal(first.hours[1].heights[1].speedKt, 5);
  assert.equal(first.hours[0].heights[3].dirDeg, 220);
  assert.equal(first.hours[2].gust10Kt, 9);
});

test('a pressure level with no height is left out, never placed at a guess', () => {
  const payload = payloadFor(WIND_POINTS);
  payload[0].hourly.geopotential_height_850hPa[0] = null;
  const first = normalizeWind(payload)[0];
  assert.ok(!first.hours[0].heights.some((h) => h.heightM === 1519));
  assert.ok(first.hours[1].heights.some((h) => h.heightM === 1519));
});

test('a null value stays null: missing wind is never zero wind', () => {
  const payload = payloadFor(WIND_POINTS);
  payload[0].hourly.wind_speed_80m[1] = null;
  payload[0].hourly.wind_gusts_10m[0] = null;
  const first = normalizeWind(payload)[0];
  assert.equal(first.hours[1].heights[1].speedKt, null);
  assert.equal(first.hours[0].gust10Kt, null);
});

test('a response that does not match the points is an error, never misassigned', () => {
  assert.throws(
    () => normalizeWind(payloadFor(WIND_POINTS.slice(1))),
    /point/i,
  );
  assert.throws(() => normalizeWind({ error: true }), TypeError);
});

test('a ragged hourly block is an error rather than shifted values', () => {
  const payload = payloadFor(WIND_POINTS);
  payload[2].hourly.wind_speed_120m.pop();
  assert.throws(() => normalizeWind(payload), /length/i);
});
