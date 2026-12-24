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
    '240 of 510, 47.1% (42.8% to 51.4%)',
    '52 of 14170, 0.4% (0.3% to 0.5%)',
    '1088 of 3687, 29.5% (28.1% to 31.0%)',
  ]) {
    assert.ok(validation.includes(figure), `still in VALIDATION.md: ${figure}`);
  }
  assert.match(text, /240 of 510/);
  assert.match(text, /47\.1%/);
  assert.match(text, /42\.8% to 51\.4%/);
  assert.match(text, /52 of 14,170/);
  assert.match(text, /0\.3% to 0\.5%/);
  assert.match(text, /1,088 of 3,687/);
  assert.match(text, /29\.5%/);
  assert.match(text, /28\.1% to 31\.0%/);
});

test("the previous method's numbers stay, labelled as previous", () => {
  for (const figure of ['92 of 124', '74.2% (95% CI 65.8% to 81.1%)', '1 of 2368', '487 of 914', '53.3% (95% CI 50.0% to 56.5%)'])
    assert.ok(validation.includes(figure), `still in VALIDATION.md: ${figure}`);
  assert.match(text, /Previous method/);
  assert.match(text, /92 of 124 area-days/);
  assert.match(text, /1 of 2,368/);
  assert.match(text, /487 of 914/);
});

test('each number carries its limit', () => {
  assert.match(text, /not a negative control/i);
  assert.match(text, /real ongoing interference or false alarms/);
  assert.match(text, /not validation of any single hex/i);
  assert.match(text, /intervals are optimistic/i);
  assert.match(text, /background in Europe, not over Israel/);
});

test('it says it measures the current small-hex rule and that the lowest tier is less specific', () => {
  assert.match(text, /current small hexes and last-3-hour rule/);
  assert.match(text, /lowest violet tier/);
});

test('it carries the awareness-only notice', () => {
  assert.match(text, /Awareness only, not for flight decisions\./);
});

test('no em dashes in the page copy', () => {
  assert.doesNotMatch(page, /—|&mdash;/);
});

test('the help panel links to the page, not the front page, and the build ships it', () => {
  assert.match(read('src/ui/helpPanel.js'), /link\.href = `\/results\.html\?lang=/);
  assert.doesNotMatch(read('index.html'), /href="\/results\.html"/);
  assert.match(read('build/vite.js'), /results: `\$\{REPO_ROOT\}\/results\.html`/);
});
