# Next session brief (paste or run `/continue-drone-map`)

You are continuing the Drone Airspace Map project (private portfolio piece, defense-tech resume). Read, in this order: `docs/STATUS.md` (handoff, most important; start with the 2026-11-24 section), `CLAUDE.md` (hard rules), `docs/superpowers/specs/2026-11-22-map-first-zones-design.md` (approved design), `docs/DECISIONS.md`.

## How to work (the owner asked for this explicitly)
- **Run for at least 90 minutes of wall-clock time, ideally 2 hours.** At the start run `date` and write the time down. Before you ever stop or write a final summary, run `date` again. If less than 90 minutes have passed and any item below is not blocked on the owner, keep going with the next item. Stop early only if EVERY remaining item needs the owner; then list exactly what you need, one question at a time.
- Do not ask questions you can answer with a sensible default. Pick, say what you picked, move on.
- Test-driven: failing test first, then code. Small commits with clear messages. End commits with the attribution line the harness gives you.
- **Commit specific files, never `git add -A`.** `scripts/load-openaip-2.ps1` contains the owner's OpenAIP key (line 8) and must never be committed. Check `git status` before every commit and never print the key.
- **Keep line endings when editing existing docs and tests** (some files are CRLF; a Python rewrite that converts them broke `railFeedsDocs.test.mjs` last time). Read with `newline=''`, or use the Edit tool.
- Evidence before claims: show test or browser evidence. The browser stalls while the full test suite runs, so run the full suite (`npm test`, about 12 minutes, `> C:/dev/data/test-run-<date>.log` in the background) only at the end, and make NO edits while it runs. For the browser: `npm run dev` (http://localhost:4173), wait 30 s for the map. `resize_window` reports success but the viewport stays 1280 px.
- The i18n scan fails on unmarked English in markup or script: `translate="no"` on standalone markup, `// i18n-ignore: reason` in script. New `msg()`/`t()` strings need all 13 locales (add 12 by script, then `node scripts/i18n.mjs --zh-hant`). Run `node --import=./build/registerVue.js --test src/i18n/catalog.test.mjs` after UI text changes.
- A new map stack or similar registry entry has hidden dependents (last time `carto-dark` missed the voice aliases and the cable globe-stack list). Grep for an existing sibling id (for example `esri-imagery`) and update every hit.
- Communication: big picture first, short, plain language, no em dashes, direct. Mark estimates as estimates.

## State (2026-11-24)
Done and verified: the map is the front door with a conditions sidebar (collapsible, bottom sheet CSS for phones), click a spot to brief it (names the spot, scrolls to the result, lists zones inside or within 2 km with limits and source), 94 real zones (16 airport buffers plus 78 OpenAIP airspaces, all orange) with four legend toggles, lighter fills and small zones on top, a grey "no zone data" fill outside Israel (Natural Earth outline), dark CARTO map loaded by redirect (terms read, `docs/sources.md`), README refreshed with a screenshot and a method and limits section. Tests: the 16 known failures only (see STATUS for the last run).

## Task queue (do in order, skip any blocked on the owner)
1. **Confirm the final state.** `git status`, `git log --oneline | head`, `npm run dev`, load the map, check the grey fill, the four toggles and a click on Tel Aviv and on Beirut (expect "No zone data for this area"). Fix anything broken before moving on.
2. **Zone click card clipping.** The card is centred on the clicked zone and its left part sits under the sidebar. Adding `#region-sidebar` to the overlay occluder list and allowing horizontal placement did nothing visible (reverted). Look at how `placement`, `verticalOnly` and the viewport margin work in `src/overlays/worldOverlay.js` and try a real fix (for example a left viewport inset equal to the sidebar width, or a width cap). Verify live. Do not spend more than 20 minutes.
3. **Light theme of the rest of the app** and **phone width in a real narrow window.** The window cannot be resized from here. Check the CSS by reading it, add unit tests of the rules, and put a short "owner check on a phone" note in STATUS. Do not claim phone width works.
4. **Interference layer depth (the project's core idea).** Per `CLAUDE.md`: after NIC/NACp hex aggregation come jamming versus spoofing indicators, source localization and a receiver-coverage layer. Use the superpowers order: brainstorming, then a SHORT design doc in `docs/superpowers/specs/`, then stop and ask the owner to approve it. Build nothing before approval. Suggested first topic: receiver coverage (where no receiver means no data, which supports the "empty is not clear" rule).
5. **Housekeeping:** the translation review list is done (`docs/TRANSLATIONS-TO-CHECK.md`, needs a native reader); refresh the standalone artifact only if the owner asks.
6. **Final:** full test run in the background (no edits meanwhile), compare to the 16 known failures (`docs/KNOWN-TEST-FAILURES.md`), update `docs/STATUS.md` (done, next, open questions), rewrite this file if the queue is done, commit, `git push`, then check `git rev-parse HEAD` against `git ls-remote origin refs/heads/main`.

## Owner decisions on file (do not re-ask)
Option B for official restriction areas covering military-linked sites (while private, generic label only). No written permission requests to authorities. Skip the Nature and Parks request form and the Codespaces fix. DJI and ICD data are link-out only (their terms forbid copying). Project name: owner will choose later, keep the working title. Look: original HUD UI, not Router's theme. Zone data is orange (unconfirmed) unless an official source we may use exists (none yet).

## Needs the owner (ask at most one at a time, only when you reach it)
1. Revoke the OpenAIP key at openaip.net (it is in git history and in the uncommitted loader script). Also ask whether to strip the key from `scripts/load-openaip-2.ps1` (never edit that file without asking).
2. Which project name.
3. CARTO terms clause 9.e ("including military end uses" under trade-control laws): keep CARTO as the basemap, or switch? Needed before the repo is ever made public.
4. **Gaza and the West Bank:** they read as "no zone data" and are shaded grey (the Natural Earth Israel outline leaves them out) even though OpenAIP draws zones there. This follows the CLAUDE.md wording "outside Israel = no data", but CLAUDE.md also names Gaza as in scope. Keep as is, or change what counts as covered?
5. The DJI screenshot idea (advised against) stays on hold unless the owner raises it.
6. Approval of the interference-layer design doc once it is written (item 4).
