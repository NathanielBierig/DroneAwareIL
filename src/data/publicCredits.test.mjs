// What a public site must show (docs/PUBLIC-RELEASE-CHECKLIST.md item 3).
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { DRONE_MAP_CREDITS } from './droneMapCredits.js';

const read = (f) =>
  readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const credit = (key) => DRONE_MAP_CREDITS.find((c) => c.key === key)?.html ?? '';
const OSM = 'https://www.openstreetmap.org/copyright';
const BY_NC = 'https://creativecommons.org/licenses/by-nc/4.0/';

test('OpenAIP is credited with its licence link and says it was modified', () => {
  assert.match(credit('openaip'), new RegExp(`href="${BY_NC}"`));
  assert.match(credit('openaip'), /modified/);
});

test('the derived databases the site serves can be downloaded under ODbL', () => {
  const html = credit('open-data');
  assert.match(html, /ODbL/);
  assert.match(html, /href="\/api\/gnss-integrity\?lat=31&amp;lon=35"/);
  const files = [...html.matchAll(/href="(file:[^"]+)"/g)].map((m) =>
    fileURLToPath(m[1]),
  );
  const packs = readdirSync(new URL('./gnss-replay/', import.meta.url)).filter(
    (name) => name !== 'index.json',
  );
  for (const file of files) assert.ok(existsSync(file), file);
  for (const name of [
    'osmDetail.json',
    'searchPlaces.js',
    'osmPlaces.json',
    'baseline-2023-09.json',
    ...packs,
  ])
    assert.ok(
      files.some((file) => file.endsWith(name)),
      `no download for ${name}`,
    );
});

for (const page of ['index.html', 'briefing.html', 'results.html']) {
  test(`${page} shows the source credits`, () => {
    const html = /<footer class="page-foot[\s\S]*?<\/footer>/.exec(read(page))?.[0];
    assert.ok(html, 'a credit footer');
    for (const href of [OSM, BY_NC, 'https://adsb.lol', 'https://open-meteo.com'])
      assert.ok(html.includes(`href="${href}`), href);
    assert.match(html, /OpenStreetMap contributors/);
  });
}

test('no published replay file still calls itself private', () => {
  const dir = new URL('./gnss-replay/', import.meta.url);
  for (const name of readdirSync(dir))
    assert.doesNotMatch(readFileSync(new URL(name, dir), 'utf8'), /Repo is private/);
  assert.doesNotMatch(read('tools/gnss-research/lib/replayPack.mjs'), /Repo is private/);
});

test('the OpenStreetMap tile credits link to the copyright page', () => {
  for (const file of [
    'src/render/cesium/mapImagery.js',
    'src/maps/globeEngine.js',
  ])
    assert.match(read(file), new RegExp(`href="${OSM}"`), file);
});

test('the briefing page links to the AIP page the CAA named, not the old one', () => {
  const html = read('briefing.html');
  assert.match(html, /href="https:\/\/www\.gov\.il\/en\/pages\/electronic-aip"/);
  assert.doesNotMatch(html, /gov\.il\/he\/pages\/aip/);
});
