import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  applyDocumentTranslations,
  formatDate,
  formatNumber,
  formatRelativeTime,
  msg,
  onLocaleChange,
  persistLocale,
  setLocale,
  t,
  tn,
} from './index.js';
import {
  LOCALE_STORAGE_KEY,
  applyDocumentLanguage,
  normalizeLocale,
  resolveLocale,
  writeStoredLocale,
} from './locale.js';

afterEach(() => setLocale('en'));

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    data,
  };
}

test('normalizeLocale folds regional variants and rejects unshipped tags', () => {
  assert.equal(normalizeLocale('en_GB'), 'en');
  assert.equal(normalizeLocale(' EN '), 'en');
  // Regional tags fold to he, and the legacy tag iw is still what some
  // browsers and OSes label Hebrew.
  assert.equal(normalizeLocale('he'), 'he');
  assert.equal(normalizeLocale('he-IL'), 'he');
  assert.equal(normalizeLocale(' HE_il '), 'he');
  assert.equal(normalizeLocale('iw'), 'he');
  assert.equal(normalizeLocale('iw-IL'), 'he');
  // Only English and Hebrew ship: every other language is unshipped.
  for (const tag of ['ru', 'de-AT', 'fr', 'pt-BR', 'ja', 'zh', 'zh-TW', 'ar-EG', 'xx'])
    assert.equal(normalizeLocale(tag), null, tag);
  assert.equal(normalizeLocale(undefined), null);
});

test('resolveLocale: ?lang= wins, then the stored choice, then browser languages, then English', () => {
  const storage = memoryStorage({ [LOCALE_STORAGE_KEY]: 'he' });
  assert.equal(
    resolveLocale({
      location: { search: '?lang=en' },
      storage,
      languages: ['he'],
    }),
    'en',
  );
  assert.equal(
    resolveLocale({ location: { search: '' }, storage, languages: ['en'] }),
    'he',
  );
  assert.equal(
    resolveLocale({
      location: { search: '?lang=xx' },
      storage: memoryStorage(),
      languages: ['ko-KR', 'he-IL'],
    }),
    'he',
  );
  assert.equal(
    resolveLocale({
      location: { search: '' },
      storage: memoryStorage(),
      languages: ['de-DE', 'ru-RU'],
    }),
    'en',
  );
  assert.equal(
    resolveLocale({
      location: { search: '' },
      storage: memoryStorage(),
      languages: ['ko'],
    }),
    'en',
  );
});

test('a throwing storage never escapes', () => {
  const storage = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  };
  assert.equal(
    resolveLocale({ location: { search: '' }, storage, languages: [] }),
    'en',
  );
  assert.equal(writeStoredLocale('he', storage), false);
});

test('applyDocumentLanguage sets lang and dir', () => {
  const doc = { documentElement: {} };
  applyDocumentLanguage(doc, 'he-IL');
  assert.deepEqual(doc.documentElement, { lang: 'he', dir: 'rtl' });
  applyDocumentLanguage(doc, 'ru-RU');
  assert.deepEqual(doc.documentElement, { lang: 'en', dir: 'ltr' });
  applyDocumentLanguage(doc, 'en');
  assert.deepEqual(doc.documentElement, { lang: 'en', dir: 'ltr' });
});

test('t() returns English text in English and translates in Hebrew', () => {
  assert.equal(t('POWERED UP'), 'POWERED UP');
  setLocale('he');
  assert.notEqual(t('POWERED UP'), 'POWERED UP');
});

test('t() interpolates named values and keeps unknown names literal', () => {
  assert.equal(
    t('Save failed: {detail}', { detail: 'disk full' }),
    'Save failed: disk full',
  );
  assert.equal(
    t('Hello {who} {missing}', { who: 'pilot' }),
    'Hello pilot {missing}',
  );
});

test('t() falls back to English for text without a translation', () => {
  setLocale('he');
  // In right to left text the value is isolated.
  assert.equal(t('No such message {n}', { n: 1 }), 'No such message \u20681\u2069');
});

test('tn() picks English and Hebrew plural forms', () => {
  const label = (count) =>
    tn(
      count,
      'POWER UP · {count} KEY WAITING',
      'POWER UP · {count} KEYS WAITING',
    );
  assert.equal(label(1), 'POWER UP · 1 KEY WAITING');
  assert.equal(label(3), 'POWER UP · 3 KEYS WAITING');
  setLocale('he');
  assert.equal(label(1), 'שדרוג · \u20681\u2069 מפתח בהמתנה');
  assert.equal(label(2), 'שדרוג · \u20682\u2069 מפתחות בהמתנה');
  assert.equal(label(3), 'שדרוג · \u20683\u2069 מפתחות בהמתנה');
});

test('t() context separates identical English with different meanings', () => {
  assert.equal(t('VISUAL', { context: 'panel' }), 'VISUAL');
  setLocale('he');
  assert.notEqual(t('VISUAL', { context: 'panel' }), t('VISUAL'));
});

test('msg() returns its text unchanged', () => {
  assert.equal(msg('Live Flights'), 'Live Flights');
});

test('Intl formatters follow the active locale', () => {
  const date = new Date(Date.UTC(2026, 0, 15));
  const options = {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  };
  assert.equal(formatDate(date, options), 'January 15, 2026');
  assert.equal(formatNumber(1234.5), '1,234.5');
  setLocale('he');
  assert.equal(formatDate(date, options), '15 בינואר 2026');
  assert.equal(formatRelativeTime(-5, 'minute'), 'לפני 5 דקות');
  assert.equal(formatNumber(1234.5), '1,234.5');
});

function fakeElement({ text = '', attributes = {} } = {}) {
  const attrs = new Map(Object.entries(attributes));
  return {
    textContent: text,
    getAttribute: (name) => (attrs.has(name) ? attrs.get(name) : null),
    setAttribute: (name, value) => attrs.set(name, value),
    attrs,
  };
}

test('applyDocumentTranslations translates opted-in text and attributes in place', () => {
  const label = fakeElement({ text: '\n  POWERED\n  UP  ' });
  const pin = fakeElement({ attributes: { title: 'POWERED UP' } });
  const unknown = fakeElement({ text: 'No such message' });
  const doc = {
    querySelectorAll(selector) {
      if (selector === '[data-i18n]') return [label, unknown];
      if (selector === '[data-i18n-title]') return [pin];
      return [];
    },
  };
  assert.equal(
    applyDocumentTranslations(doc),
    0,
    'English leaves markup alone',
  );
  setLocale('he');
  assert.equal(applyDocumentTranslations(doc), 2);
  assert.equal(label.textContent, t('POWERED UP'));
  assert.equal(pin.attrs.get('title'), t('POWERED UP'));
  assert.equal(unknown.textContent, 'No such message');
  // A later pass starts from the English source, so every switch applies.
  setLocale('en');
  assert.equal(applyDocumentTranslations(doc), 2, 'English restores');
  assert.equal(label.textContent, 'POWERED UP');
  assert.equal(pin.attrs.get('title'), 'POWERED UP');
  // Text that code wrote since is the new source; a pass leaves it alone.
  label.textContent = 'Error: offline';
  setLocale('he');
  applyDocumentTranslations(doc);
  assert.equal(label.textContent, 'Error: offline');
});

test('onLocaleChange listeners hear each change until removed', () => {
  const heard = [];
  const off = onLocaleChange(() => heard.push(t('POWERED UP')));
  const broken = onLocaleChange(() => {
    throw new Error('broken listener');
  });
  const error = console.error;
  console.error = () => {};
  try {
    setLocale('he');
    setLocale('he');
    assert.deepEqual(heard, [t('POWERED UP')], 'once, in the new locale');
    off();
    setLocale('en');
    assert.equal(heard.length, 1);
  } finally {
    console.error = error;
    broken();
  }
});

test('applyDocumentTranslations reads data-i18n-context for element text', () => {
  const option = fakeElement({
    text: 'VISUAL',
    attributes: { 'data-i18n-context': 'panel' },
  });
  const doc = {
    querySelectorAll: (selector) =>
      selector === '[data-i18n]' ? [option] : [],
  };
  setLocale('he');
  applyDocumentTranslations(doc);
  assert.equal(option.textContent, t('VISUAL', { context: 'panel' }));
  assert.notEqual(option.textContent, t('VISUAL'));
});

test('persistLocale keeps the choice in ?lang when storage is blocked', () => {
  const calls = [];
  const location = { href: 'https://gev.local/?x=1#scene=a' };
  const history = {
    replaceState: (_s, _t, url) => calls.push(['replace', url]),
  };
  const storage = {
    setItem() {
      throw new Error('blocked');
    },
  };
  assert.equal(persistLocale('he', { location, history, storage }), 'he');
  assert.deepEqual(calls, [
    ['replace', 'https://gev.local/?x=1&lang=he#scene=a'],
  ]);
});

test('persistLocale stores the choice, keeps the hash, strips ?lang', () => {
  const storage = memoryStorage();
  const calls = [];
  const location = { href: 'https://gev.local/?lang=en&x=1#scene=a' };
  const history = {
    replaceState: (_s, _t, url) => calls.push(['replace', url]),
  };
  assert.equal(persistLocale('he', { location, history, storage }), 'he');
  assert.equal(storage.data.get(LOCALE_STORAGE_KEY), 'he');
  assert.deepEqual(calls, [['replace', 'https://gev.local/?x=1#scene=a']]);
  // An address without ?lang is left as it is.
  calls.length = 0;
  persistLocale('en', {
    location: { href: 'https://gev.local/#scene=a' },
    history,
    storage,
  });
  assert.deepEqual(calls, []);
});

test('tn() shows a caller-formatted count and still picks the form by number', () => {
  const label = (n) =>
    tn(n, '{count} map object', '{count} map objects', {
      count: formatNumber(n),
    });
  assert.equal(label(12345), '12,345 map objects');
  assert.equal(tn(12345, '{count} file', '{count} files'), '12345 files');
  setLocale('he');
  try {
    assert.equal(label(12345), '\u206812,345\u2069 אובייקטי מפה');
    assert.equal(label(1), '\u20681\u2069 אובייקט מפה');
  } finally {
    setLocale('en');
  }
});
