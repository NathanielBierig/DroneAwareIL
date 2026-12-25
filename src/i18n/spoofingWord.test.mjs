import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const he = JSON.parse(
  readFileSync(new URL('./locales/he.json', import.meta.url), 'utf8'),
);

test('Hebrew says זיוף for spoofing, one word everywhere (owner, 2026-12-25)', () => {
  const spoofing = Object.entries(he).filter(
    ([key, value]) => typeof value === 'string' && /spoof/i.test(key),
  );
  assert.ok(spoofing.length > 0);
  for (const [key, value] of spoofing) {
    assert.match(value, /זיוף/, key);
    assert.doesNotMatch(value, /הטעיה/, key);
  }
});
