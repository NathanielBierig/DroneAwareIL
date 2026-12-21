// src/i18n/page.test.mjs — an application with its own language choice starts,
// follows and switches the page's language as the globe picker does.
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { LOCALE_STORAGE_KEY } from './locale.js';
import {
  followPageLocale,
  getLocale,
  startPageLocale,
  switchLocale,
} from './page.js';
import { setLocale } from './index.js';

afterEach(() => setLocale('en'));

function memoryStorage() {
  const data = new Map();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
  };
}

function page(elements = []) {
  return {
    documentElement: { lang: '', dir: '' },
    querySelectorAll: (selector) =>
      selector === '[data-i18n]' ? elements : [],
  };
}

/** A data-i18n element, as applyDocumentTranslations reads one. */
function marked(text) {
  return {
    textContent: text,
    hasAttribute: (name) => name === 'data-i18n',
    getAttribute: () => null,
  };
}

test('the page starts in ?lang=, else the stored choice, with lang and dir set', () => {
  const doc = page();
  const storage = memoryStorage();
  storage.setItem(LOCALE_STORAGE_KEY, 'he');
  assert.equal(
    startPageLocale(doc, {
      location: { search: '?lang=en' },
      storage,
      languages: ['he'],
    }),
    'en',
  );
  assert.equal(getLocale(), 'en');
  assert.deepEqual(doc.documentElement, { lang: 'en', dir: 'ltr' });
  assert.equal(
    startPageLocale(doc, { location: { search: '' }, storage, languages: [] }),
    'he',
  );
  assert.deepEqual(doc.documentElement, { lang: 'he', dir: 'rtl' });
});

test("the page's data-i18n markup is in its language from the start", () => {
  const close = marked('Close');
  startPageLocale(page([close]), {
    location: { search: '?lang=he' },
    storage: memoryStorage(),
    languages: [],
  });
  assert.equal(close.textContent, 'סגירה');
});

test('a switch is stored, drops ?lang, and the followed page takes it', () => {
  const doc = page();
  const stop = followPageLocale(doc);
  const storage = memoryStorage();
  const replaced = [];
  const options = {
    location: { href: 'https://example.test/?lang=fr#view' },
    history: { replaceState: (_s, _t, url) => replaced.push(url) },
    storage,
  };
  assert.equal(switchLocale('he', options), 'switched');
  assert.equal(getLocale(), 'he');
  assert.equal(storage.data.get(LOCALE_STORAGE_KEY), 'he');
  assert.deepEqual(replaced, ['https://example.test/#view']);
  assert.deepEqual(doc.documentElement, { lang: 'he', dir: 'rtl' });
  stop();
  switchLocale('en', options);
  assert.deepEqual(doc.documentElement, { lang: 'he', dir: 'rtl' });
});

test('choosing the active language, or one that falls back to it, changes nothing', () => {
  const storage = memoryStorage();
  const options = {
    location: { href: 'https://example.test/' },
    history: { replaceState() {} },
    storage,
  };
  assert.equal(switchLocale('en', options), 'unchanged');
  assert.equal(switchLocale('xx', options), 'unchanged');
  assert.equal(storage.data.size, 0);
  assert.equal(
    switchLocale('ru', options),
    'unchanged',
    'an unshipped language is English',
  );
  assert.equal(switchLocale('he-IL', options), 'switched');
  assert.equal(getLocale(), 'he');
  assert.equal(switchLocale('he', options), 'unchanged');
});
