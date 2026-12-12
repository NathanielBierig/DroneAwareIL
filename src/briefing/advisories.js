// Published advisories shown in the briefing as context: issuer, publication
// date, link, a staleness label and what was (not) read. Pure functions; the
// data is a versioned JSON file (src/data/advisories/advisories.json).
//
// Hard rules kept here: every entry is named, dated and sourced (validateAdvisories
// fails otherwise); a stale advisory is labelled stale, never hidden or shown as
// current; missing data reads "unavailable", never an empty block that looks like
// "no advisories"; the block is context only and never feeds the verdict.

import { T, advisorySummary } from './sidebarText.js';

const DAY_MS = 86_400_000;
const MONTH_DAYS = 30.44;
const VERIFIED = Object.freeze({
  'list-page': "Title and date are from the issuer's list page; full text not read here.",
  page: "Summary is from the issuer's page; the full document was not read here.",
  'full-text': '',
});
const REQUIRED = ['id', 'title', 'issuer', 'published', 'url', 'accessed'];

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** How old a publication date is, in words. A bad or future date is "date unknown". */
export function staleLabel(published, now) {
  const at = Date.parse(published);
  if (!Number.isFinite(at) || at > now + DAY_MS) return 'publication date unknown';
  const days = Math.floor((now - at) / DAY_MS);
  if (days <= 0) return 'published today';
  if (days === 1) return 'published 1 day ago';
  if (days < 60) return `published ${days} days ago`;
  const months = Math.round(days / MONTH_DAYS);
  const base = `published ${months} months ago`;
  // A full year old or more is flagged, so the label never reads as current.
  return days >= 365 ? `${base}, may be out of date; check the source` : base;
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
    if (!(entry?.verified in VERIFIED)) problems.push(`${at}: verified must be one of ${Object.keys(VERIFIED).join(', ')}`);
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
    summary: entry.summary ?? '',
    ageLabel: staleLabel(entry.published, now),
    verifiedNote: VERIFIED[entry.verified] ?? 'Verification level unknown.',
  }));
}

const safeUrl = (url) => (/^https?:\/\//i.test(String(url)) ? String(url) : null);

function lineItem(row) {
  const href = safeUrl(row.url);
  const title = href
    ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(row.title)}</a>`
    : esc(row.title);
  return `<li class="zone-item"><p><strong>${title}</strong> <span class="tag">${esc(row.issuer)}</span></p><p>${esc(row.ageLabel)} (${esc(row.published)}). ${esc(row.summary)}</p><p class="evidence">${esc(row.verifiedNote)} Last checked ${esc(row.accessed)}.</p></li>`;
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
  const dates = (data?.entries ?? []).map((e) => e.accessed).filter((d) => typeof d === 'string' && d);
  return dates.length ? dates.sort().at(-1) : null;
}

const CONTEXT_ONLY = 'Advisories are context only and do not change the verdict above.';

/** The briefing's "Latest published advisory" block: one entry, open. */
export function latestAdvisoryHtml(data, now) {
  const rows = advisoryLines(data, now);
  const heading = `<h2 id="latest-advisory-h">${esc(T.latestAdvisory)}</h2>`;
  const latest = latestAdvisory(rows);
  if (!latest)
    return `<section class="zones latest-advisory" aria-labelledby="latest-advisory-h">${heading}<p>Advisories are unavailable right now. Nothing can be said about published advisories here.</p></section>`;
  return `<section class="zones latest-advisory" aria-labelledby="latest-advisory-h">${heading}<ul class="zone-list">${lineItem(latest)}</ul><p class="evidence">${CONTEXT_ONLY}</p></section>`;
}

/** The briefing's "Published advisories" toggle, closed by default (issue 18). */
export function advisorySectionHtml(data, now) {
  const rows = advisoryLines(data, now);
  const summary = `<summary><span class="fold-title">${esc(advisorySummary(rows.length, latestAdvisory(rows)))}</span></summary>`;
  if (!rows.length)
    return `<details class="zones advisories fold">${summary}<div class="fold-body"><p>Published advisories are unavailable right now. Nothing can be said about published advisories here.</p></div></details>`;
  return `<details class="zones advisories fold">${summary}<div class="fold-body"><ul class="zone-list">${rows.map(lineItem).join('')}</ul><p class="evidence">${CONTEXT_ONLY}</p></div></details>`;
}
