import assert from 'node:assert/strict';
import test from 'node:test';
import { probePasses } from '../scripts/smoke-region.mjs';

test('the page must answer 200', () => {
  assert.equal(probePasses('page', 200), true);
  assert.equal(probePasses('page', 500), false);
});

test('the GNSS route may be rate limited or cooling down but not broken', () => {
  for (const ok of [200, 429, 503]) assert.equal(probePasses('gnss', ok), true);
  for (const bad of [404, 500]) assert.equal(probePasses('gnss', bad), false);
});

test('an unknown probe never passes', () => {
  assert.equal(probePasses('other', 200), false);
});

test('the METAR route passes when mounted, even if upstream is struggling, not when missing', () => {
  for (const ok of [200, 429, 502]) assert.equal(probePasses('aviation', ok), true);
  for (const bad of [404, 500]) assert.equal(probePasses('aviation', bad), false);
});

test('the TAF and wind routes pass when mounted, not when missing', () => {
  for (const name of ['taf', 'wind']) {
    for (const ok of [200, 429, 502]) assert.equal(probePasses(name, ok), true);
    for (const bad of [404, 500]) assert.equal(probePasses(name, bad), false);
  }
});

test('the briefing page must answer 200', () => {
  assert.equal(probePasses('briefing', 200), true);
  assert.equal(probePasses('briefing', 404), false);
});
