import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setLocale } from '../../i18n/index.js';
import { normalizeDroneAirspaceSnapshot } from './records.js';
import { buildDroneAirspaceCard } from './cards.js';
import { zoneNameText, zoneSourceText } from './zoneText.js';

const rows = normalizeDroneAirspaceSnapshot(
  JSON.parse(
    readFileSync(
      new URL('../../data/zones/regional-zones.geojson', import.meta.url),
      'utf8',
    ),
  ),
);
const unofficial = rows.filter((row) => row.typeCode === 'U');
const official = rows.filter((row) => row.typeCode === 'C');
const hebrew = /[\u0590-\u05FF]/;
const strip = (text) => text.replace(/[\u2068\u2069]/g, '');

function inHebrew(fn) {
  setLocale('he');
  try {
    return fn();
  } finally {
    setLocale('en');
  }
}

test('English shows the names and source lines as written', () => {
  for (const row of rows) {
    assert.equal(zoneNameText(row.name), row.name);
    assert.equal(zoneSourceText(row.agency), row.agency);
  }
});

test('no shipped zone is called unconfirmed any more (owner, 2026-12-23)', () => {
  for (const row of rows)
    assert.doesNotMatch(`${row.name} ${row.agency}`, /unconfirmed/i);
});

test('Hebrew: every source line our tools wrote is translated, keeping provider, licence and date (issue 66)', () => {
  inHebrew(() => {
    for (const row of unofficial) {
      const text = strip(zoneSourceText(row.agency));
      assert.match(text, hebrew, row.agency);
      assert.match(text, /^מקור: /);
      assert.match(text, /OpenAIP \(CC BY-NC 4\.0\)|OurAirports/);
      assert.match(text, /\d{4}-\d{2}-\d{2}/);
      if (/AIP Israel/.test(row.agency)) {
        assert.match(text, /gov\.il\/en\/pages\/electronic-aip/);
        assert.match(text, /NOTAM/);
      }
    }
  });
});

test('Hebrew: the official AIP source line stays exactly as published', () => {
  inHebrew(() => {
    assert.ok(official.length > 0);
    for (const row of official)
      assert.equal(zoneSourceText(row.agency), row.agency);
  });
});

test('Hebrew: our generic zone names are translated, published names are not', () => {
  inHebrew(() => {
    assert.equal(
      zoneNameText('Airspace (community data, unofficial)'),
      'מרחב אווירי (נתוני קהילה, לא רשמי)',
    );
    assert.equal(
      strip(
        zoneNameText('Ben Gurion International Airport (LLBG) airport buffer'),
      ),
      'אזור חיץ סביב Ben Gurion International Airport (LLBG)',
    );
    assert.equal(zoneNameText('BEN GURION CTR'), 'BEN GURION CTR');
  });
});

test('Hebrew: a community zone card says Unofficial, with a Hebrew name and source', () => {
  const row = unofficial.find(
    (r) => r.name === 'Airspace (community data, unofficial)',
  );
  assert.ok(row, 'the shipped data has a community zone');
  inHebrew(() => {
    const card = buildDroneAirspaceCard(row);
    assert.match(card.title, /^אזור לא רשמי · מרחב אווירי/);
    assert.ok(card.details.some((line) => /^מקור: OpenAIP/.test(strip(line))));
  });
});
