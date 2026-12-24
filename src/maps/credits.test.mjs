import assert from 'node:assert/strict';
import test from 'node:test';
import { setLocale } from '../i18n/index.js';
import { localizeCreditMarkup } from './credits.js';

const OUTLINE =
  'Made with Natural Earth · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>';

test('English credits stay as written', () => {
  assert.equal(localizeCreditMarkup(OUTLINE), OUTLINE);
  assert.equal(localizeCreditMarkup(null), null);
});

test('Hebrew: the credit words are translated, provider names and the OSM link are not (issue 66)', () => {
  setLocale('he');
  try {
    const html = localizeCreditMarkup(OUTLINE);
    assert.doesNotMatch(html, /Made with/);
    assert.match(html, /Natural Earth/);
    assert.match(html, /© OpenStreetMap contributors<\/a>$/);
    assert.match(html, /openstreetmap\.org\/copyright/);
  } finally {
    setLocale('en');
  }
});
