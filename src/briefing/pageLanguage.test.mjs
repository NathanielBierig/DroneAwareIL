// Issue 67: briefing.html and results.html follow the map's language.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import { Window } from 'happy-dom';
import { LOCALE_STORAGE_KEY } from '../i18n/locale.js';
import { setLocale } from '../i18n/index.js';
import { startPageLanguage } from './pageLanguage.js';

const PAGES = ['briefing.html', 'results.html'];
const read = (f) =>
  readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

/** The page as the browser parses it, without its scripts and stylesheets. */
function load(page) {
  const doc = new Window().document;
  const html = read(page)
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<link[^>]*>/g, '');
  doc.write(html);
  return doc;
}

const storage = (locale) => ({
  getItem: (key) => (key === LOCALE_STORAGE_KEY ? locale : null),
});
const start = (doc, search, stored = null, languages = []) =>
  startPageLanguage(doc, {
    location: { search },
    storage: storage(stored),
    languages,
  });

afterEach(() => setLocale('en'));

for (const page of PAGES) {
  test(`${page} reads right to left in Hebrew from the address`, () => {
    const doc = load(page);
    assert.equal(start(doc, '?lang=he'), 'he');
    assert.equal(doc.documentElement.lang, 'he');
    assert.equal(doc.documentElement.dir, 'rtl');
    assert.match(doc.querySelector('h1').textContent, /[א-ת]/);
    assert.match(doc.title, /[א-ת]/);
    assert.match(doc.body.textContent, /למודעות בלבד, לא להחלטות טיסה\./);
  });

  test(`${page} follows the stored choice, and the address wins over it`, () => {
    assert.equal(start(load(page), '', 'he'), 'he');
    const doc = load(page);
    assert.equal(start(doc, '?lang=en', 'he'), 'en');
    assert.equal(doc.documentElement.dir, 'ltr');
  });

  test(`${page} leaves no English sentence in Hebrew`, () => {
    const doc = load(page);
    start(doc, '?lang=he');
    // Names, licences and file paths stay as written.
    for (const el of doc.querySelectorAll('[translate="no"], code')) el.remove();
    for (const el of doc.querySelectorAll('[data-i18n]'))
      assert.match(el.textContent, /[א-ת]/, el.textContent.trim().slice(0, 60));
    assert.doesNotMatch(doc.body.textContent, /(?:\b[a-z]{2,}\b[ ,]+){3}/);
  });

  test(`${page} hands the address language on to the map link`, () => {
    const doc = load(page);
    start(doc, '?lang=he');
    assert.match(
      doc.querySelector('a.back').getAttribute('href'),
      /^\/\?lang=he#v=2&/,
    );
    const stored = load(page);
    start(stored, '', 'he');
    assert.match(stored.querySelector('a.back').getAttribute('href'), /^\/#v=2&/);
  });

  test(`${page} sets its language before any other script of its own`, () => {
    const scripts = [...read(page).matchAll(/<script[^>]*src="([^"]+)"/g)].map(
      (m) => m[1],
    );
    assert.equal(scripts[0], '/src/briefing/pageLanguage.js');
    assert.match(read(page), /<html [^>]*data-page-language/);
  });
}

test('the Hebrew results keep every number of the English page', () => {
  const doc = load('results.html');
  const numbers = (el) =>
    (el.textContent.match(/\d[\d.,-]*\d|\d/g) ?? []).map(String).sort();
  const marked = [...doc.querySelectorAll('main [data-i18n]')];
  const english = marked.map(numbers);
  start(doc, '?lang=he');
  marked.forEach((el, i) =>
    assert.deepEqual(numbers(el), english[i], el.textContent.trim().slice(0, 60)),
  );
});
