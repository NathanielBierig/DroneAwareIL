// Published advisories shown in the briefing as context: issuer, publication
// date, link, a staleness label and what was (not) read. Pure functions; the
// data is a versioned JSON file (src/data/advisories/advisories.json).
//
// Hard rules kept here: every entry is named, dated and sourced (validateAdvisories
// fails otherwise); a stale advisory is labelled stale, never hidden or shown as
// current; missing data reads "unavailable", never an empty block that looks like
// "no advisories"; the block is context only and never feeds the verdict.

import { T, advisorySummary } from './sidebarText.js';
import { getLocale, msg, t, tn } from './i18nText.js';

const DAY_MS = 86_400_000;
const MONTH_DAYS = 30.44;
/** A last check older than this many days is said to be possibly out of date. */
const CHECK_MAX_DAYS = 7;
const VERIFIED = Object.freeze({
  'list-page': msg(
    "Title and date are from the issuer's list page; full text not read here.",
  ),
  page: msg(
    "Summary is from the issuer's page; the full document was not read here.",
  ),
  'full-text': '',
});
const REQUIRED = ['id', 'title', 'issuer', 'published', 'url', 'accessed'];

const ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** How old a publication date is, in words. A bad or future date is "date unknown". */
export function staleLabel(published, now) {
  const at = Date.parse(published);
  if (!Number.isFinite(at) || at > now + DAY_MS)
    return t('publication date unknown');
  const days = Math.floor((now - at) / DAY_MS);
  if (days <= 0) return t('published today');
  if (days < 60)
    return tn(days, 'published {count} day ago', 'published {count} days ago');
  const months = Math.round(days / MONTH_DAYS);
  // A full year old or more is flagged, so the label never reads as current.
  return days >= 365
    ? tn(
        months,
        'published {count} month ago, may be out of date; check the source',
        'published {count} months ago, may be out of date; check the source',
      )
    : tn(months, 'published {count} month ago', 'published {count} months ago');
}

/** The same age without "published", for the toggle title: "26 days ago". */
export function ageWords(published, now) {
  const at = Date.parse(published);
  if (!Number.isFinite(at) || at > now + DAY_MS) return t('date unknown');
  const days = Math.floor((now - at) / DAY_MS);
  if (days <= 0) return t('today');
  if (days < 60) return tn(days, '{count} day ago', '{count} days ago');
  const months = Math.round(days / MONTH_DAYS);
  return days >= 365
    ? tn(
        months,
        '{count} month ago, may be out of date; check the source',
        '{count} months ago, may be out of date; check the source',
      )
    : tn(months, '{count} month ago', '{count} months ago');
}

/** Problems found in an advisory file; an empty list means it is valid. */
export function validateAdvisories(data) {
  const problems = [];
  if (!data || !Array.isArray(data.entries)) return ['entries is missing'];
  const seen = new Set();
  data.entries.forEach((entry, index) => {
    const at = `entry ${index} (${entry?.id ?? 'no id'})`;
    for (const field of REQUIRED)
      if (typeof entry?.[field] !== 'string' || !entry[field].trim())
        problems.push(`${at}: ${field} is missing`);
    if (entry?.id) {
      if (seen.has(entry.id)) problems.push(`${at}: duplicate id`);
      seen.add(entry.id);
    }
    if (!(entry?.verified in VERIFIED))
      problems.push(
        `${at}: verified must be one of ${Object.keys(VERIFIED).join(', ')}`,
      );
  });
  return problems;
}

/** Display rows, in file order. */
export function advisoryLines(data, now) {
  if (!data || !Array.isArray(data.entries)) return [];
  return data.entries.map((entry) => ({
    id: entry.id,
    title: entry.title,
    issuer: entry.issuer,
    country: entry.country ?? null,
    published: entry.published,
    accessed: entry.accessed,
    url: entry.url,
    // The Hebrew summary on a Hebrew page (UX review 2026-12-13).
    summary:
      (String(getLocale()).startsWith('he') && entry.summaryHe) ||
      entry.summary ||
      '',
    ageLabel: staleLabel(entry.published, now),
    age: ageWords(entry.published, now),
    verifiedNote: VERIFIED[entry.verified]
      ? t(VERIFIED[entry.verified])
      : VERIFIED[entry.verified] === ''
        ? ''
        : t('Verification level unknown.'),
  }));
}

const safeUrl = (url) =>
  /^https?:\/\//i.test(String(url)) ? String(url) : null;

function lineItem(row) {
  const href = safeUrl(row.url);
  const title = href
    ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(row.title)}</a>`
    : esc(row.title);
  // Titles, issuers and summaries are the issuer's own words: kept as
  // published, in their own direction.
  return `<li class="zone-item"><p><strong dir="auto">${title}</strong> <span class="tag" dir="auto">${esc(row.issuer)}</span></p><p>${esc(row.ageLabel)} (<span dir="ltr">${esc(row.published)}</span>). <span dir="auto">${esc(row.summary)}</span></p><p class="evidence">${esc(row.verifiedNote)} ${esc(t('Last checked {date}.', { date: row.accessed }))}</p></li>`;
}

/** The most recently published row, by date (not file order); null when none. */
export function latestAdvisory(rows) {
  let best = null;
  let bestAt = -Infinity;
  for (const row of rows) {
    const at = Date.parse(row.published);
    if (Number.isFinite(at) && at > bestAt) {
      best = row;
      bestAt = at;
    }
  }
  return best ?? rows[0] ?? null;
}

/** The newest "last checked" date across the file, for the "Data as of" line. */
export function advisoriesCheckedOn(data) {
  const dates = (data?.entries ?? [])
    .map((e) => e.accessed)
    .filter((d) => typeof d === 'string' && d);
  return dates.length ? dates.sort().at(-1) : null;
}

/**
 * The note shown when the list was last checked over a week ago. The oldest
 * check date counts, so one entry left unchecked is not hidden by the others.
 */
function outdatedNote(rows, now) {
  const [oldest] = rows
    .map((row) => String(row.accessed))
    .sort((a, b) => (Date.parse(a) || 0) - (Date.parse(b) || 0));
  const days = Math.floor((now - Date.parse(oldest)) / DAY_MS);
  if (days <= CHECK_MAX_DAYS) return '';
  return `<p class="notice" role="note">${esc(t("These advisories may be out of date: last checked {date}. See the issuers' pages for the latest.", { date: oldest }))}</p>`;
}

const CONTEXT_ONLY = msg(
  'Advisories are context only and do not change the verdict above.',
);

/** The briefing's "Latest published advisory" block: one entry, open. */
export function latestAdvisoryHtml(data, now) {
  const rows = advisoryLines(data, now);
  const heading = `<h2 id="latest-advisory-h">${esc(T.latestAdvisory)}</h2>`;
  const latest = latestAdvisory(rows);
  if (!latest)
    return `<section class="zones latest-advisory" aria-labelledby="latest-advisory-h">${heading}<p>${esc(t('Advisories are unavailable right now. Nothing can be said about published advisories here.'))}</p></section>`;
  return `<section class="zones latest-advisory" aria-labelledby="latest-advisory-h">${heading}${outdatedNote(rows, now)}<ul class="zone-list">${lineItem(latest)}</ul><p class="evidence">${esc(t(CONTEXT_ONLY))}</p></section>`;
}

/** The briefing's "Published advisories" toggle, closed by default (issue 18). */
export function advisorySectionHtml(data, now) {
  const rows = advisoryLines(data, now);
  const summary = `<summary><span class="fold-title">${esc(advisorySummary(rows.length, latestAdvisory(rows)))}</span></summary>`;
  if (!rows.length)
    return `<details class="zones advisories fold">${summary}<div class="fold-body"><p>${esc(t('Published advisories are unavailable right now. Nothing can be said about published advisories here.'))}</p></div></details>`;
  return `<details class="zones advisories fold">${summary}<div class="fold-body"><ul class="zone-list">${rows.map(lineItem).join('')}</ul><p class="evidence">${esc(t(CONTEXT_ONLY))}</p></div></details>`;
}
