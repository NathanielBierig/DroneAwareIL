import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRegionalWeather } from './regionalModel.js';
test('missing weather observations never assert clear conditions', () => {
  for (const value of [null, undefined, '', ' ', false, true]) {
    assert.equal(
      normalizeRegionalWeather({ current: { temperature_2m: value } }),
      null,
    );
  }
  const record = normalizeRegionalWeather({
    current: { temperature_2m: 0, weather_code: null, wind_speed_10m: false },
  });
  assert.equal(record.temperatureC, 0);
  assert.equal(record.weatherCode, null);
  assert.equal(record.windKph, null);
});
