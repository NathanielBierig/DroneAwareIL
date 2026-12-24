import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  onLocaleChange,
  setLocale,
  setMessageOverrides,
  t,
  tn,
  translateKnown,
} from './index.js';
import * as page from './page.js';

afterEach(() => {
  setMessageOverrides({});
  setLocale('en');
});

test('a host shows its own text for a Core message, in English and each locale', () => {
  setMessageOverrides({
    en: { 'Board cleared.': 'Board wiped.' },
    he: { 'Board cleared.': 'הלוח נמחק' },
  });
  assert.equal(t('Board cleared.'), 'Board wiped.');
  setLocale('he');
  assert.equal(t('Board cleared.'), 'הלוח נמחק');
  // A locale the host did not word shows the host's English, not Core's text.
  setMessageOverrides({ en: { 'Board cleared.': 'Board wiped.' } });
  assert.equal(t('Board cleared.'), 'Board wiped.');
  // Messages it does not name stay Core's.
  assert.equal(t('That shape could not be placed.'), translateKnown('That shape could not be placed.'));
  assert.notEqual(t('That shape could not be placed.'), 'That shape could not be placed.');
});

test('overrides interpolate, take contexts and plurals, and reach translateKnown', () => {
  setMessageOverrides({
    en: {
      'Imported {file}': 'Opened {file}',
      'action|CLEAR': 'WIPE',
      '{count} cameras': { one: '{count} feed', other: '{count} feeds' },
    },
  });
  assert.equal(t('Imported {file}', { file: 'a.zip' }), 'Opened a.zip');
  assert.equal(t('CLEAR', { context: 'action' }), 'WIPE');
  assert.equal(t('CLEAR'), 'CLEAR');
  assert.equal(tn(1, '{count} camera', '{count} cameras'), '1 feed');
  assert.equal(tn(3, '{count} camera', '{count} cameras'), '3 feeds');
  assert.equal(translateKnown('Imported {file}'), 'Opened {file}');
  // English forms follow English plural rules in any locale.
  for (const locale of ['he']) {
    setLocale(locale);
    // Hebrew isolates the number in right to left text.
    const plain = (text) => text.replace(/[\u2068\u2069]/g, '');
    assert.equal(plain(tn(1, '{count} camera', '{count} cameras')), '1 feed');
    assert.equal(plain(tn(21, '{count} camera', '{count} cameras')), '21 feeds');
    assert.equal(plain(tn(0, '{count} camera', '{count} cameras')), '0 feeds');
  }
});

test('an entry of the wrong kind is ignored, and Core translates', () => {
  setLocale('he');
  const core = {
    t: t('That shape could not be placed.'),
    tn: tn(3, '{count} camera', '{count} cameras'),
  };
  setMessageOverrides({
    en: { 'That shape could not be placed.': {}, '{count} cameras': 'cams' },
  });
  assert.equal(t('That shape could not be placed.'), core.t);
  assert.equal(tn(3, '{count} camera', '{count} cameras'), core.tn);
});

test('each call replaces the overrides, words listeners again, and ignores junk', () => {
  let calls = 0;
  const stop = onLocaleChange(() => calls++);
  setMessageOverrides({
    en: { EXPORT: 'SAVE' },
    xx: { EXPORT: 'no' },
    de: null,
  });
  assert.equal(t('EXPORT'), 'SAVE');
  setMessageOverrides({ en: { IMPORT: 'OPEN' } });
  assert.equal(t('EXPORT'), 'EXPORT');
  assert.equal(t('IMPORT'), 'OPEN');
  // An empty entry counts as none.
  setMessageOverrides({ en: { IMPORT: '' } });
  assert.equal(t('IMPORT'), 'IMPORT');
  assert.equal(calls, 3);
  stop();
});

test('the package entry exports the translator and the overrides', () => {
  for (const name of [
    't',
    'tn',
    'msg',
    'translateKnown',
    'setMessageOverrides',
    'formatNumber',
  ])
    assert.equal(typeof page[name], 'function', name);
});
