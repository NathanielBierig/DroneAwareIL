import assert from 'node:assert/strict';
import test from 'node:test';
import { inRegion } from '../config/region.js';
import { MILITARY } from '../maps/outlineBasemap/select.js';
import { PLACES } from './places.js';
import {
  ALL_PLACES,
  SEARCH_PLACES,
  findSearchPlace,
  nearestTown,
  normalizeSearch,
  suggestPlaces,
} from './searchPlaces.js';
import { inZoneDataCoverage } from './zoneInfo.js';

test('the search knows every town and village, not only the big cities', () => {
  assert.ok(ALL_PLACES.length > 1900, `${ALL_PLACES.length} places`);
  assert.deepEqual(ALL_PLACES.slice(0, SEARCH_PLACES.length), SEARCH_PLACES);
});

test('every place is inside the coverage region, with a unique id, and no military-sounding name', () => {
  const ids = new Set();
  const names = new Set();
  for (const place of ALL_PLACES) {
    assert.ok(inRegion(place.lat, place.lon), `${place.name} is outside the region`);
    assert.ok(!ids.has(place.id), `duplicate id ${place.id}`);
    if (SEARCH_PLACES.includes(place))
      assert.ok(!names.has(place.name), `duplicate name ${place.name}`);
    else assert.ok(inZoneDataCoverage(place.lat, place.lon), place.name);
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

test('smaller towns and villages are found in both languages and common spellings', () => {
  for (const [name, ...texts] of [
    ['Ramat Gan', 'ramat gan', 'רמת גן'],
    ['Bnei Brak', 'Bnei Brak', 'בני ברק'],
    ['Kiryat Gat', 'Qiryat Gat', 'קרית גת', 'קריית גת'],
    ['Umm al-Fahm', 'umm el fahm', 'אום אל פחם'],
    ['Zikhron Yaakov', 'zichron yaakov', 'zichron', 'זכרון יעקב'],
    ['Sde Boker', 'sede boker', 'שדה בוקר'],
    ['Netiv HaGdud', 'נתיב הגדוד'],
  ])
    for (const text of texts)
      assert.equal(findSearchPlace(text)?.name, name, text);
});

test('two places of one name are both offered and never chosen between', () => {
  assert.equal(findSearchPlace('Arraba'), null);
  const twins = suggestPlaces('Arraba').filter((p) => p.name === 'Arraba');
  assert.equal(twins.length, 2);
  assert.notEqual(nearestTown(twins[0]).name, nearestTown(twins[1]).name);
});

test('suggestions put the big towns first, and a typo is offered but not gone to', () => {
  assert.equal(suggestPlaces('tel')[0].id, 'tel-aviv');
  assert.equal(suggestPlaces('kir')[0].id, 'kiryat-shmona');
  assert.ok(suggestPlaces('a'.repeat(5000)).length === 0);
  assert.ok(suggestPlaces('ra').length <= 8);
  assert.equal(findSearchPlace('bnai brak'), null);
  assert.equal(suggestPlaces('bnai brak')[0].name, 'Bnei Brak');
  assert.deepEqual(suggestPlaces('London'), []);
});
