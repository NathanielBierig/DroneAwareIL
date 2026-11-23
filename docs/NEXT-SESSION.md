# Next session brief (paste or run `/continue-drone-map`)

You are continuing the Drone Airspace Map project (private portfolio piece, defense-tech resume). Read, in this order: `docs/STATUS.md` (handoff, most important), `CLAUDE.md` (hard rules), `docs/superpowers/specs/2026-11-22-map-first-zones-design.md` (approved design), `docs/DECISIONS.md`.

## How to work (the owner asked for this explicitly)
- **Run for at least 90 minutes of wall-clock time, ideally 2 hours.** At the start run `date` and write the time down. Before you ever stop or write a final summary, run `date` again. If less than 90 minutes have passed and any item below is not blocked on the owner, keep going with the next item. The previous session stopped early; do not repeat that.
- Stop early only if EVERY remaining item needs the owner. Then list exactly what you need, one question at a time.
- Do not ask questions you can answer with a sensible default. Pick, say what you picked, move on.
- Test-driven: failing test first, then code. Small commits with clear messages. End commits with the attribution line the harness gives you.
- **Commit specific files, never `git add -A`.** `scripts/load-openaip-2.ps1` may contain the owner's OpenAIP key in plain text (line 8). It must never be committed. Check `git status` before every commit and never print the key.
- Evidence before claims: show test or browser evidence. The browser stalls while the full test suite runs, so run the full suite (`npm test`, about 8 minutes) in the background only at the end. For the browser, `npm run dev` (http://localhost:4173), wait 20 to 30 s for the map.
- The i18n scan fails on unmarked English in markup or script: use `translate="no"` on standalone markup and `// i18n-ignore: reason` in script (see `src/briefing/page.js`). Run `node --import=./build/registerVue.js --test src/i18n/catalog.test.mjs` after UI text changes.
- Communication: big picture first, short, plain language, no em dashes, direct. Mark estimates as estimates.

## State (2026-11-23)
Done and verified: front door is the map with a conditions sidebar (original HUD look), click a spot to brief it, big-word condition tiles, per-class altitude lists with wind up to 3 km, 78 real OpenAIP Israel airspaces plus 16 airport buffers (all orange), working title "Drone Airspace Map", layer renamed. Tests: 16 known failures only (`docs/KNOWN-TEST-FAILURES.md`).

## Task queue (do in order, skip any blocked on the owner)
1. **Zone legibility (owner complaint: zones are hard to see).** The 94 zones overlap into one muddy orange block. Fix: per-category toggles (Airports 5 km buffers, Control zones, Restricted or prohibited areas, Other), per-category legend, draw order (small on top), lower fill and clearer outlines, click card shows altitude limits and source. Keep all of it orange (unconfirmed); red only for an official source we may use (none yet). Restricted, danger and prohibited areas stay nameless ("Restricted area (community data, unconfirmed)").
2. **(DONE 2026-11-24, see STATUS) Dark transit-style flat map.** Remaining: investigate the bare-URL camera drift noted in STATUS, and read the CARTO legal text. Original note: The street map is light with Arabic labels. Preferred: CARTO Dark Matter raster (`docs/sources.md`, free non-commercial with a free key from carto.com/basemaps/apikey, attribution OpenStreetMap and CARTO, legal text at carto.com/legal/basemap-terms still to read). Needs the owner's key in an env var, never in the repo; serve it through a server-side proxy route like the other providers. If there is no key yet, build the source so it activates when the key exists, and make the best keyless option meanwhile (for example English-only OSM labels or a darker style). Add it to `src/maps/catalog.js`, make it the home map (`src/config/homeView.js`, keep `briefing.html` link equal, a test enforces it).
3. **Layout polish.** At 1280 px the layer panel overlaps the Context panel. Add a collapse button to the sidebar, make it work at phone width (the browser window cannot be resized; use CSS media queries and a unit test of the rules), check light-theme leftovers.
4. **Sidebar shows what was clicked.** Name the spot (nearest preset place or "Selected coordinates"), scroll the results into view after a click, and show "no data outside Israel" for zone info outside Israel (hard rule: no-fly data outside Israel is "no data", never clear).
5. **Zone info in the briefing.** When the briefed spot is inside or near a zone, say so in the sidebar with source and as-of date (reuse the zone file, `src/briefing/`). Awareness only, never "clear".
6. **Portfolio polish.** Refresh README with current screenshots and a short method and limits section (interference indicators are not proof of jamming, validation numbers in `docs/VALIDATION.md`). Refresh the standalone artifact only if the owner asks.
7. **Final:** full test run in the background, compare to the 16 known failures, update `docs/STATUS.md` (done, next, open questions), commit, check `git rev-parse HEAD` against `git ls-remote origin refs/heads/main`.

## Owner decisions on file (do not re-ask)
Option B for official restriction areas covering military-linked sites (while private, generic label only). No written permission requests to authorities. Skip the Nature and Parks request form and the Codespaces fix for now. DJI and ICD data are link-out only (their terms forbid copying); the DJI screenshot idea needs an explicit owner decision, and if ever used every zone is orange, credited to DJI. Project name: owner will choose later, keep the working title. Look: original HUD UI, not Router's theme; Router only inspired the layout and the dark flat map.

## Needs the owner (ask at most one at a time, only when you reach it)
Which project name. Whether to try the DJI screenshot after seeing the OpenAIP zones.
