# Published advisories in the briefing: dated, linked, cited (DRAFT, needs owner approval)

Date: 2026-11-25. Status: draft, written while the owner was away. Nothing is built from it until the owner approves.

## Why
"Pull up more data" was left open. The cheapest data that adds real credibility is not another feed. It is the official advice that already exists, shown next to our own indicators and clearly labelled: what aviation authorities have published about the area, with source, date and a link. A hiring manager reads "GNSS indicators are raised here, and the Israeli CAA and EASA both published advisories about this" as an analyst who knows the field. It also answers the standing criticism of the GNSS layer ("ADS-B reports accuracy, not cause") with outside context instead of a stronger claim.

## What the user will see
In the conditions sidebar, below "Drone zones here", a short block "Published advisories" with at most four lines, for example:
- "EASA conflict zone information note: Israel, published 2026-11-16. Advisory text only." (link to the EASA page)
- "EASA CZIB-2026-06-R3: Lebanon, 2026-07-08." (link)
- "EASA CZIB-2026-08-R4: Jordan, 2026-07-22." (link)
- "Israeli CAA GNSS outage advisory AP 2.1.058A, 2024-07-25: jamming and spoofing have risen since February 2022." (link)

Each line shows its source name, the date it was published, the date we last checked it, and a staleness label ("published 9 days ago", "published 16 months ago, may be out of date"). The block is shown for any spot, because the advisories are region-wide. It always ends with: "Advisories are context only. Awareness only, not for flight decisions."

## What the lines will and will not say
- Only what was read. The research notes (`docs/sources.md`, 2026-11-24) say the EASA list page was read but the bulletin full text was NOT, and that the CAA GNSS PDF itself was not read (only the page). So v1 shows title, number, country, published date and link, plus the one sentence already read on each page. No paraphrase of bulletin contents. Anything unverified is flagged as unverified in the data file.
- No claim that an advisory "closes" or "restricts" airspace unless the cited page says so. The Israeli CAA "Current situation" page (last update 2026-06-09, Tel Aviv FIR open to civil traffic) does not name Gaza and is NOT used as a Gaza source.
- Quoting rule: the CAA terms allow a reasonable quotation with the source named; no copying or republishing of pages. One short quoted sentence per advisory at most, always attributed.
- No military unit names, positions or operations anywhere in these lines (hard rule). Advisories are about civil aviation risk.

## How it is stored (same pattern as the reference-lines rule)
- One versioned data file `src/data/advisories/advisories.json`, array of entries with: `id`, `title`, `issuer`, `country`, `published` (ISO date), `url`, `accessed` (the date we checked the page), `verified` (`list-page` | `full-text` | `unverified`), `quote` (optional, short, attributed), and a file-level `as_of`.
- A pure function `advisoryLines(data, now)` turns the file into display rows with the staleness label. A test pins the label wording for 9 days, 6 months and 16 months, and a test fails if an entry has no `issuer`, `published`, `url` or `accessed` (the "one named, dated, sourced entry" rule).
- A small section renderer next to `zoneInfo.js` (`src/briefing/advisories.js`), HTML-escaped like the zone section. About 5 new short strings in the sidebar only if they go through `msg()`; to avoid new translations in v1 the labels reuse existing strings where possible and the rest is data (names and dates are not translated).

## Honesty rules kept
- Dated, sourced, with a staleness label. A stale advisory is labelled stale, never hidden and never presented as current.
- The block is context. It never changes the Go/No-Go verdict and is not mixed into the interference level.
- If the data file is missing or fails to load, the block shows "Advisories unavailable" (never an empty block that reads as "no advisories").

## Tests (written first)
1. Staleness labels at 9 days, 6 months and 16 months.
2. Every entry must carry issuer, published date, url and accessed date (data validity test over the real file).
3. Unverified entries render a visible "not read in full" note.
4. HTML escaping of titles and quotes; a missing file renders "unavailable".
5. The briefing page test: the block appears for a clicked spot and for a spot outside the core area.

## Steps and rough size
1. Data file and validity test, `advisoryLines` and labels (about 45 minutes).
2. Section renderer and wiring into the sidebar and briefing page (about 45 minutes).
3. Live check in Chrome and a screenshot (needs the dev server).
4. Update `docs/sources.md` with `verified` status per entry and the date checked.

## What I cannot do alone
Re-reading the EASA bulletins and the CAA PDF (to move entries from `list-page` to `full-text`) means fetching third-party pages again. That is read-only, but it costs time and the PDF may not parse; do it only if the owner wants quotations.

## Open questions for the owner (defaults used if no answer)
1. Which advisories? (Default: the four above.) Add Syria and Egypt (Sinai) advisories now that the owner wants some Syria and Sinai data? They have not been researched.
2. Show the block for every spot, or only near the border areas? (Default: every spot.)
3. Include the Israeli CAA "Current situation" page (2026-06-09) as a fifth line? (Default: no, it is five months old and says nothing about the drone airspace.)

## Not in scope
Observed wind from the Israel Meteorological Service (needs an IMS token and terms that did not render: an outward-facing step, owner decision), GPSJam or Flightradar24 comparisons (link-out only, already allowed, no data copied), publishing.
