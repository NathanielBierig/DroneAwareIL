import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AIP_STATUS } from '../../data/zones/aipEdition.js';
import { setLocale } from '../../i18n/index.js';
import { normalizeDroneAirspaceSnapshot } from './records.js';
import { buildDroneAirspaceCard } from './cards.js';
import { aipSnapshotLine, zoneNameText, zoneSourceText } from './zoneText.js';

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
      zoneNameText('Unnamed airspace'),
      'מרחב אווירי ללא שם',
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
    (r) => r.name === 'Unnamed airspace',
  );
  assert.ok(row, 'the shipped data has a community zone');
  inHebrew(() => {
    const card = buildDroneAirspaceCard(row);
    assert.match(card.title, /^מרחב אווירי ללא שם · אזור לא רשמי/);
    assert.ok(card.details.some((line) => /^מקור: OpenAIP/.test(strip(line))));
  });
});

const lead = (row) => strip(buildDroneAirspaceCard(row).details[0]);

test('every official zone popup opens with the AIP edition, snapshot and Consult NOTAM (issue 75)', () => {
  const amendment = AIP_STATUS.edition.amendment.replace('AIRAC ', '');
  assert.match(amendment, /^AMDT \d+\/\d+$/);
  for (const row of official)
    assert.ok(
      lead(row).endsWith(`\nAIP snapshot, ${amendment}. Consult NOTAM.`),
      row.name,
    );
  inHebrew(() => {
    for (const row of official) {
      const line = lead(row).split('\n')[1];
      assert.match(line, hebrew);
      for (const kept of [amendment, 'snapshot', 'Consult NOTAM'])
        assert.ok(line.includes(kept), `${row.name}: ${kept}`);
    }
  });
});

test('the popup line takes the edition from the zone, not from the code', () => {
  const zone = (edition) => ({
    typeCode: 'C',
    agency: `Source: AIP Israel ENR 5.1, Civil Aviation Authority of Israel, ${edition}effective 2027-02-18.`,
  });
  assert.equal(
    aipSnapshotLine(zone('AIRAC AMDT 001/2027, ')),
    'AIP snapshot, AMDT 001/2027. Consult NOTAM.',
  );
  assert.equal(
    aipSnapshotLine(zone('')),
    'AIP snapshot, effective 2027-02-18. Consult NOTAM.',
  );
  assert.equal(
    aipSnapshotLine({ typeCode: 'C', agency: null }),
    'AIP snapshot. Consult NOTAM.',
  );
});

test('no community zone popup carries the AIP line, even when its source names the AIP', () => {
  assert.ok(unofficial.some((row) => /AIP Israel/.test(row.agency)));
  for (const row of unofficial) {
    assert.equal(aipSnapshotLine(row), null);
    assert.doesNotMatch(lead(row), /snapshot|NOTAM/);
  }
});

test('Hebrew: an official zone has a Hebrew label with its ID, and its English name in the source line', () => {
  inHebrew(() => {
    for (const row of official) {
      const id = row.stableId.replace('aip:', '');
      const label = /^Prohibited/.test(row.name) ? 'אזור אסור' : 'אזור מוגבל';
      const card = buildDroneAirspaceCard(row);
      assert.ok(strip(card.title).startsWith(`${label} ${id} · `), card.title);
      assert.ok(
        card.details.some((d) => strip(d) === `${row.name} · ${row.agency}`),
        row.name,
      );
    }
  });
});
