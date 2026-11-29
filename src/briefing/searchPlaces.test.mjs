import assert from 'node:assert/strict';
import test from 'node:test';
import { inRegion } from '../config/region.js';
import { MILITARY } from '../maps/outlineBasemap/select.js';
import { PLACES } from './places.js';
import { SEARCH_PLACES, findSearchPlace, normalizeSearch } from './searchPlaces.js';

test('the search list is more than the 7 quick choices but not many: 30 to 50 places', () => {
  assert.ok(SEARCH_PLACES.length > PLACES.length);
  assert.ok(SEARCH_PLACES.length >= 30 && SEARCH_PLACES.length <= 50, `${SEARCH_PLACES.length} places`);
});

test('every place is inside the coverage region, with a unique id and name, and no military-sounding name', () => {
  const ids = new Set();
  const names = new Set();
  for (const place of SEARCH_PLACES) {
    assert.ok(inRegion(place.lat, place.lon), `${place.name} is outside the region`);
    assert.ok(!ids.has(place.id), `duplicate id ${place.id}`);
    assert.ok(!names.has(place.name), `duplicate name ${place.name}`);
    ids.add(place.id);
    names.add(place.name);
    assert.ok(!MILITARY.test(place.name), `${place.name} sounds military`);
  }
});

test('the 7 quick choices are all searchable, and sit where the quick list puts them (within 5 km)', () => {
  for (const quick of PLACES) {
    const found = findSearchPlace(quick.name);
    assert.ok(found, `${quick.name} is not searchable`);
    const km = Math.hypot((found.lat - quick.lat) * 111, (found.lon - quick.lon) * 94);
    assert.ok(km < 5, `${quick.name} is ${km.toFixed(1)} km from its quick-choice point`);
  }
});

test('spelling, case and punctuation do not matter', () => {
  assert.equal(normalizeSearch("Be'er Sheva"), 'beersheva');
  for (const text of ["Be'er Sheva", 'beer-sheva', 'BEERSHEVA', 'Beersheba', ' beer sheba '])
    assert.equal(findSearchPlace(text)?.id, 'be-er-sheva', text);
  assert.equal(findSearchPlace('Tel Aviv-Yafo')?.id, 'tel-aviv');
  assert.equal(findSearchPlace('Zefat')?.id, 'safed');
  assert.equal(findSearchPlace('gaza')?.id, 'gaza-city');
});

test('a prefix that fits exactly one place finds it; an ambiguous or unknown text finds nothing', () => {
  assert.equal(findSearchPlace('ramal')?.id, 'ramallah');
  assert.equal(findSearchPlace('ra'), null, 'Ra’anana and Ramallah both start with ra');
  assert.equal(findSearchPlace('Atlantis'), null);
  assert.equal(findSearchPlace(''), null);
  assert.equal(findSearchPlace('x'), null, 'one letter is not a search');
  assert.equal(findSearchPlace(undefined), null);
});
