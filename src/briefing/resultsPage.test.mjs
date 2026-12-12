import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (f) =>
  readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const page = read('results.html');
const validation = read('docs/VALIDATION.md');
const text = page.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('the three headline numbers match docs/VALIDATION.md', () => {
  for (const figure of [
    '92 of 124',
    '74.2% (95% CI 65.8% to 81.1%)',
    '1 of 2368',
    '487 of 914',
    '53.3% (95% CI 50.0% to 56.5%)',
  ]) {
    assert.ok(validation.includes(figure), `still in VALIDATION.md: ${figure}`);
  }
  assert.match(text, /92 of 124/);
  assert.match(text, /74\.2%/);
  assert.match(text, /65\.8% to 81\.1%/);
  assert.match(text, /1 of 2,368/);
  assert.match(text, /0\.0% to 0\.2%/);
  assert.match(text, /487 of 914/);
  assert.match(text, /53\.3%/);
  assert.match(text, /50\.0% to 56\.5%/);
});

test('each number carries its limit', () => {
  assert.match(text, /not a negative control/i);
  assert.match(text, /real ongoing interference or false alarms/);
  assert.match(text, /not validation of any single hex/i);
  assert.match(text, /intervals are optimistic/i);
  assert.match(text, /background in Europe, not over Israel/);
});

test('it says these measure the older daily rule and the new looks are not validated', () => {
  assert.match(text, /older daily rule/);
  assert.match(text, /24-hour (looks|views) have not been validated/);
});

test('it carries the awareness-only notice', () => {
  assert.match(text, /Awareness only, not for flight decisions\./);
});

test('no em dashes in the page copy', () => {
  assert.doesNotMatch(page, /—|&mdash;/);
});

test('the help panel links to the page, not the front page, and the build ships it', () => {
  assert.match(read('src/ui/helpPanel.js'), /link\.href = '\/results\.html'/);
  assert.doesNotMatch(read('index.html'), /href="\/results\.html"/);
  assert.match(read('build/vite.js'), /results: `\$\{REPO_ROOT\}\/results\.html`/);
});
