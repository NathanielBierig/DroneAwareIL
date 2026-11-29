import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultMapSources } from './defaultSources.js';
import { creditFromMarkup } from '../render/creditMarkup.js';

test('the outline map credits both Natural Earth and OpenStreetMap, with the OSM licence link (ODbL needs the credit)', () => {
  const outline = createDefaultMapSources().sources.find((s) => s.descriptor.id === 'outline');
  const credit = creditFromMarkup(outline.credit);
  assert.match(credit.text, /Natural Earth/);
  assert.match(credit.text, /© OpenStreetMap contributors/);
  assert.equal(credit.href, 'https://www.openstreetmap.org/copyright');
  assert.equal(credit.linkText, '© OpenStreetMap contributors');
});
