import assert from 'node:assert/strict';
import test from 'node:test';
import advisoryData from '../data/advisories/advisories.json' with { type: 'json' };
import {
  advisoryLines,
  advisoriesCheckedOn,
  advisorySectionHtml,
  latestAdvisory,
  latestAdvisoryHtml,
  staleLabel,
  validateAdvisories,
} from './advisories.js';

const DAY = 86_400_000;
const NOW = Date.parse('2026-11-25T12:00:00Z');
const daysAgo = (n) => new Date(NOW - n * DAY).toISOString().slice(0, 10);
const entry = (over = {}) => ({
  id: 'x1',
  title: 'EASA information note: Testland',
  issuer: 'EASA',
  country: 'IL',
  published: '2026-11-16',
  url: 'https://example.org/advisory',
  accessed: '2026-11-24',
  verified: 'list-page',
  summary: 'Advisory text only.',
  ...over,
});
const data = (entries) => ({ as_of: '2026-11-25', entries });

test('staleness label: days, months, and "may be out of date" from a year on', () => {
  assert.equal(staleLabel(daysAgo(0), NOW), 'published today');
  assert.equal(staleLabel(daysAgo(1), NOW), 'published 1 day ago');
  assert.equal(staleLabel(daysAgo(9), NOW), 'published 9 days ago');
  assert.equal(staleLabel(daysAgo(183), NOW), 'published 6 months ago');
  assert.match(staleLabel(daysAgo(490), NOW), /^published 16 months ago, may be out of date/);
  assert.match(staleLabel(daysAgo(365), NOW), /may be out of date/);
});

test('a bad or future date is said plainly, never as fresh', () => {
  assert.match(staleLabel('not a date', NOW), /date unknown/);
  assert.match(staleLabel(daysAgo(-5), NOW), /date unknown/);
});

test('rows carry source, dates, link, a label and the verification note', () => {
  const [row] = advisoryLines(data([entry()]), NOW);
  assert.equal(row.issuer, 'EASA');
  assert.equal(row.published, '2026-11-16');
  assert.equal(row.accessed, '2026-11-24');
  assert.equal(row.url, 'https://example.org/advisory');
  assert.equal(row.ageLabel, 'published 9 days ago');
  assert.match(row.verifiedNote, /full text not read/i);
});

test('verification notes: list-page and page say what was not read, full-text says nothing', () => {
  const rows = advisoryLines(
    data([
      entry({ id: 'a', verified: 'list-page' }),
      entry({ id: 'b', verified: 'page' }),
      entry({ id: 'c', verified: 'full-text' }),
    ]),
    NOW,
  );
  assert.match(rows[0].verifiedNote, /list page/i);
  assert.match(rows[1].verifiedNote, /full document was not read/i);
  assert.equal(rows[2].verifiedNote, '');
});

test('the section lists every entry with a link, issuer, date and the context-only line', () => {
  const html = advisorySectionHtml(data([entry(), entry({ id: 'y', title: 'Second' })]), NOW);
  assert.match(html, /2 published advisories/);
  assert.match(html, /href="https:\/\/example\.org\/advisory"/);
  assert.match(html, /EASA/);
  assert.match(html, /2026-11-16/);
  assert.match(html, /published 9 days ago/);
  assert.match(html, /Second/);
  assert.match(html, /context only/i);
  // Said once at the top of the briefing (issue 18), not repeated here.
  assert.doesNotMatch(html, /not for flight decisions/i);
});

// Issue 18: a closed toggle with a summary that stands on its own, plus the
// latest advisory shown open above it.
test('the toggle is closed and its title says how many, which is latest and how old', () => {
  const html = advisorySectionHtml(
    data([entry({ id: 'a', title: 'Older', published: daysAgo(40) }), entry({ id: 'b', title: 'Newer', published: daysAgo(3) })]),
    NOW,
  );
  assert.match(html, /^<details class="zones advisories fold">/);
  assert.doesNotMatch(html, /<details[^>]* open/);
  assert.match(html, /<summary><span class="fold-title">2 published advisories, latest: Newer, 3 days ago<\/span><\/summary>/);
});

test('the latest advisory is the newest by date, not the first in the file', () => {
  const rows = advisoryLines(data([entry({ id: 'a', title: 'Older', published: daysAgo(40) }), entry({ id: 'b', title: 'Newer', published: daysAgo(3) })]), NOW);
  assert.equal(latestAdvisory(rows).title, 'Newer');
  const html = latestAdvisoryHtml(data([entry({ id: 'a', title: 'Older', published: daysAgo(40) }), entry({ id: 'b', title: 'Newer', published: daysAgo(3) })]), NOW);
  assert.match(html, /Latest published advisory/);
  assert.match(html, /Newer/);
  assert.doesNotMatch(html, /Older/);
  assert.match(html, /context only/i);
});

test('with no advisories the latest block and the toggle say unavailable, never none', () => {
  assert.match(latestAdvisoryHtml(null, NOW), /unavailable/i);
  assert.match(advisorySectionHtml({ entries: [] }, NOW), /<span class="fold-title">Published advisories unavailable right now/);
  assert.doesNotMatch(advisorySectionHtml({ entries: [] }, NOW), /0 published/);
});

test('the "Data as of" date for advisories is the newest last-checked date', () => {
  assert.equal(advisoriesCheckedOn(data([entry({ accessed: '2026-11-20' }), entry({ id: 'z', accessed: '2026-11-24' })])), '2026-11-24');
  assert.equal(advisoriesCheckedOn(null), null);
});

test('titles, summaries and urls are HTML-escaped', () => {
  const html = advisorySectionHtml(
    data([entry({ title: '<b>x</b>', summary: '<i>y</i>', url: 'https://e.org/?a=1&b="2"' })]),
    NOW,
  );
  assert.doesNotMatch(html, /<b>x<\/b>/);
  assert.doesNotMatch(html, /<i>y<\/i>/);
  assert.doesNotMatch(html, /b="2"/);
});

test('a link that is not http or https is not made clickable', () => {
  const html = advisorySectionHtml(data([entry({ url: 'javascript:alert(1)' })]), NOW);
  assert.doesNotMatch(html, /href="javascript/i);
});

test('missing or empty data says unavailable, never an empty block that reads as none', () => {
  for (const bad of [null, undefined, {}, { entries: [] }, { entries: 'x' }]) {
    const html = advisorySectionHtml(bad, NOW);
    assert.match(html, /unavailable/i);
    assert.doesNotMatch(html, /<ul/);
  }
});

test('an entry missing issuer, published, url or accessed is rejected by validation', () => {
  for (const field of ['issuer', 'published', 'url', 'accessed', 'title', 'id']) {
    const bad = entry();
    delete bad[field];
    const problems = validateAdvisories(data([bad]));
    assert.ok(problems.some((p) => p.includes(field)), field);
  }
  assert.deepEqual(validateAdvisories(data([entry()])), []);
});

test('duplicate ids and unknown verification values are rejected', () => {
  assert.ok(validateAdvisories(data([entry(), entry()])).some((p) => /duplicate/i.test(p)));
  assert.ok(validateAdvisories(data([entry({ verified: 'maybe' })])).some((p) => /verified/.test(p)));
});

test('the real advisory file is valid, has the five approved entries (Syria added 2026-11-25 on owner OK), and dates in the past', () => {
  assert.deepEqual(validateAdvisories(advisoryData), []);
  assert.equal(advisoryData.entries.length, 5);
  const ids = advisoryData.entries.map((e) => e.id);
  assert.deepEqual(
    ids.sort(),
    ['caa-gnss-ap-2-1-058a', 'easa-czib-2017-03-r21-syria', 'easa-czib-2026-06-r3-lebanon', 'easa-czib-2026-08-r4-jordan', 'easa-israel-note-2026-11-16'].sort(),
  );
  for (const e of advisoryData.entries)
    assert.ok(Date.parse(e.published) <= Date.parse(advisoryData.as_of) + DAY, e.id);
});

test('advisories never claim a closure the sources do not state', () => {
  const text = JSON.stringify(advisoryData).toLowerCase();
  assert.doesNotMatch(text, /airspace is closed|no-fly|prohibited from flying/);
});

test('the Lebanon summary says not to operate, as CZIB-2026-06-R3 does', () => {
  // Recheck 2026-12-27: it said "advisory text only", which understated it.
  const lebanon = advisoryData.entries.find((e) => e.country === 'LB');
  assert.match(lebanon.summary, /not to operate in Lebanon's airspace at any altitude, except to and from Beirut/);
  assert.match(lebanon.summaryHe, /לא לטוס/);
});

// Issue 32: a last check over 7 days old is said plainly in the side bar.
test('a check over 7 days old adds a "may be out of date" note under the latest advisory', () => {
  const html = (ago) => latestAdvisoryHtml(data([entry({ accessed: daysAgo(ago) })]), NOW);
  assert.doesNotMatch(html(0), /may be out of date/);
  assert.doesNotMatch(html(7), /may be out of date/);
  assert.match(html(8), new RegExp(`may be out of date: last checked ${daysAgo(8)}`));
});

test('one entry left unchecked dates the whole list; an unreadable check date counts as old', () => {
  const mixed = data([entry({ accessed: daysAgo(1) }), entry({ id: 'z', accessed: daysAgo(20) })]);
  assert.match(latestAdvisoryHtml(mixed, NOW), new RegExp(`may be out of date: last checked ${daysAgo(20)}`));
  assert.match(latestAdvisoryHtml(data([entry({ accessed: 'soon' })]), NOW), /may be out of date/);
});

test('in Hebrew every advisory summary shows its Hebrew text', async () => {
  // UX review 2026-12-13: the summary stayed English on the Hebrew page.
  const { setLocale } = await import('../i18n/index.js');
  const data = (await import('../data/advisories/advisories.json', { with: { type: 'json' } })).default;
  for (const entry of data.entries) assert.ok(entry.summaryHe, `${entry.id} has summaryHe`);
  await setLocale('he');
  try {
    const rows = advisoryLines(data, Date.parse('2026-12-13T12:00:00Z'));
    for (const row of rows) assert.doesNotMatch(row.summary, /operators are told/i);
  } finally {
    await setLocale('en');
  }
});
