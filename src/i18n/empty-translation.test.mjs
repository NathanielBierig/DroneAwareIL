// An empty or blank translation must not count as done.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkCatalog,
  extractMessages,
  readCatalog,
} from '../../scripts/i18n.mjs';
import { getCatalog, setLocale, t, tn, translateKnown } from './index.js';

const messages = extractMessages();
const EMPTY = 'DATA LAYERS';
const BLANK = 'Awareness only, not for flight decisions.';

for (const locale of ['he']) {
  test(`${locale}: checkCatalog rejects an empty or blank translation`, () => {
    const catalog = { ...readCatalog(locale), [EMPTY]: '', [BLANK]: '  ' };
    const { errors } = checkCatalog(locale, catalog, messages);
    assert.ok(
      errors.some((e) => e.includes(`"${EMPTY}"`)),
      'empty string passes the check',
    );
    assert.ok(
      errors.some((e) => e.includes(`"${BLANK}"`)),
      'blank string passes the check',
    );
  });
}

test('t() and translateKnown() fall back to English for an empty entry', () => {
  const he = getCatalog('he');
  const saved = he[EMPTY];
  he[EMPTY] = '';
  setLocale('he');
  try {
    assert.equal(t(EMPTY), EMPTY);
    assert.equal(translateKnown(EMPTY), EMPTY);
  } finally {
    he[EMPTY] = saved;
    setLocale('en');
  }
});

test('tn() skips an empty plural form', () => {
  const he = getCatalog('he');
  const KEY = '{count} data layers could not be cleared';
  const saved = he[KEY];
  setLocale('he');
  try {
    he[KEY] = { ...saved, one: ' ' };
    assert.equal(
      tn(1, '{count} data layer could not be cleared', KEY),
      saved.other.replace('{count}', '\u20681\u2069'),
    );
    he[KEY] = { one: '', two: '', other: '' };
    assert.equal(tn(1, '{count} data layer could not be cleared', KEY), '\u20681\u2069 data layer could not be cleared');
    assert.equal(tn(3, '{count} data layer could not be cleared', KEY), '\u20683\u2069 data layers could not be cleared');
  } finally {
    he[KEY] = saved;
    setLocale('en');
  }
});
