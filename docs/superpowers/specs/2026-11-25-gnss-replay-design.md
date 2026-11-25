# GNSS replay: see an event day next to a quiet day (DRAFT, needs owner approval)

Date: 2026-11-25. Status: draft, written while the owner was away. Nothing is built from it until the owner approves. Numbers below were read from `C:\dev\data\gnss-store.sqlite` on 2026-11-25 (read-only).

## The problem in one paragraph
The GNSS interference layer is the hero of the project, but with live data it is usually a wall of grey hatching: the live feed is thin (about 11 aircraft in fallback mode), no hex reaches the 5-aircraft minimum, so no violet shows. A visitor sees nothing happen. We already hold 24 days of real ADS-B history for the Israel region, including documented event days. Replay lets the map show the violet on demand, with a clear "this is history, not live" label, and lets a viewer compare an event day with a quiet day.

## What the owner will see
1. A small "Replay" control in the GNSS layer panel: a day menu (a few named days), an hour slider (UTC) and a "Back to live" button.
2. While replaying, a fixed banner on the map: "REPLAY: 13 Jun 2025, 07:00 UTC. Historical data, not live." The live feed is paused (not mixed in), so a replayed hex can never be read as current.
3. The same violet look and legend as live (solid, dots, outline, hatching, cross-hatching), computed with the same thresholds, so what you see is exactly what the live layer would have shown that hour.
4. A thin strip under the slider: the share of degraded reports for each hour of the chosen day (a 24-bar sparkline). The eye lands on the spikes without scrubbing.
5. Phase 2 (separate approval): "compare" mode, the chosen day next to a quiet baseline day, and the "unusual for this area" view (see the baseline problem below).

## Evidence from the store (Israel region, share of reports flagged degraded)
| Day | What it is | Reports | Degraded share | Worst hour (UTC) |
|---|---|---|---|---|
| 2026-11-20 | recent, quiet-looking | 43,571 | 6.2% | 17% |
| 2023-09-18 | pre-event baseline | 32,860 | 11.1% | 29% |
| 2023-10-25 | documented crew report, Tel Aviv FIR | 15,965 | 11.5% | 34% |
| 2023-10-16 | documented crew report, Tel Aviv FIR | 14,710 | 29.3% | 55% |
| 2025-06-13 | June 2025 conflict day | 9,549 | 32.1% | 94% at 07:00 |

What this tells us, plainly:
- **Best showcase days:** 2025-06-13 (up to 94% in one hour, clearly visible) and 2023-10-16 (29%, up to 55%). Best quiet contrast: 2026-11-20 (6%).
- **2023-10-25 is weak.** It is a documented event but looks like a baseline day here (11.5%). Showing it would not make the point and it should not be oversold. It stays in the validation report (recall 57.6% there) but is not a hero day.
- **The baseline problem is real.** The layer calls a hex "medium" at 2% degraded and "high" at 10% (`GNSS_MEDIUM_PERCENT`, `GNSS_HIGH_PERCENT` in `src/layers/gnss/records.js`). The quiet baseline day is already 11%, so a plain replay will paint much of a quiet day violet too. The handoff figure of 53% flagged on quiet days is a different measure (aircraft, not reports), but the conclusion is the same: a raw level is not enough. Phase 2 therefore compares each cell-hour with that cell's own quiet-day level.
- Two measures exist (per report in the store, per aircraft in the validation harness). The replay must use the live layer's own rule, and the doc and the UI must say which one is drawn.

## How it works (smallest honest design)
- **Data pack, not the database.** The sqlite store (1.1 GB) lives outside the repo and must stay there (CLAUDE.md: no large datasets in the repo). A small script, `tools/gnss-research/make-replay-pack.mjs`, reads the store read-only and writes one JSON file per chosen day to `src/data/gnss-replay/<day>.json`: for each hour and each H3 cell (resolution 4, the same cells as the live layer; 172 cells appear in the Israel region), the counts `total`, `degraded` and the number of distinct aircraft. Measured 2026-11-25: 645 to 1,811 cell-hours per day, so 18 to 52 KB of JSON per day (142 KB for the four days), small enough to commit. No aircraft identifiers (icao), no positions of individual aircraft: only cell counts. That also keeps the pack harmless for the "no military positions" rule (ADS-B civil/adsb.lol data aggregated to hexes, military-flagged aircraft already excluded by the pipeline; the script must assert this and fail if the filter list is missing).
- **Layer reads the pack.** `src/layers/gnss/replay.js` (pure): given a pack and an hour, returns the same cell entries the live binning (`binGnssCells`) returns, so `createGnssLook()` and the legend need no change. The layer gets a `setReplay({day, hour} | null)` switch. `null` means live. The live source is paused while a replay is on.
- **Control and banner.** One small component in the layer panel (day select, hour slider, back-to-live) and a banner element, using the existing UI kit controls (the UI-kit scan forbids hand-built controls in script). New text needs 13 locales (about 8 short strings).
- **Packs shipped:** 2025-06-13, 2023-10-16, 2023-09-18, 2026-11-20 (4 packs, under 250 KB total, estimate). `2023-10-25` is left out on purpose (see above) unless the owner wants it.
- **Licence.** adsb.lol history is ODbL (CLAUDE.md) while the tar notice says CC0 (open decision in STATUS). Cell counts are a derived database: the pack carries `source`, `licence: ODbL` and an attribution line, and the replay banner credits adsb.lol. Because the repo is private nothing is published; reconcile the licence question before any public release.

## Honesty rules kept
- "Interference indicators", never "jamming" as fact. The replay says "indicators of reduced navigation accuracy" and names the documented event only with its source and the line "FIR-level report, not a measurement of this spot".
- Replay data is labelled history everywhere it shows. Live and replay are never drawn together.
- No-data and sparse cells stay hatched in replay (a cell with fewer than 5 aircraft is not called clear).
- Awareness only, not for flight decisions, stays on the page.

## Tests (written first)
- Pack builder: given a tiny in-memory fixture, output has the right cell counts, no icao field, sorted, deterministic; fails when the military list is missing.
- `replay.js`: an hour with 50% degraded in a cell with 12 aircraft is "high"; 3 aircraft is "sparse"; an hour with no rows is "no data" (never "normal").
- Layer: replay on pauses the live source and sets the banner text; back to live restores it; a replay entry never carries a live timestamp.
- i18n catalog test for the new strings, UI-kit scan, existing GNSS tests unchanged.

## Steps and rough size
1. Pack builder and 4 packs (about 1 hour).
2. `replay.js` and layer switch (about 1 hour).
3. Control, banner, sparkline, locales (about 1.5 hours).
4. Live check in Chrome (needs the dev server and memory; the check shows the 94% hour and a quiet hour side by side), screenshot into `docs/media/fork/`.
5. Phase 2 after approval: baseline compare view.

## Open questions for the owner (defaults used if no answer)
1. Hero days: use 2025-06-13, 2023-10-16, 2023-09-18, 2026-11-20? (Default: yes; 2023-10-25 left out.)
2. Compare mode in phase 1 or phase 2? (Default: phase 2.)
3. Is it OK that the replay shows a documented event as context only ("FIR-level report"), with no claim about a specific spot? (Default: yes.)

## Not in scope
Source localization, a live "unusual compared with normal" view, new data downloads, publishing.

## Measured on 2026-11-25: how much violet each day would really show
Computed from the store with the live layer's own rules (a cell counts only with at least 5 distinct aircraft in the hour; "medium" from 2% degraded reports, "high" from 10%). Per hour and H3 cell, Israel region:

| Day | Observed cell-hours (5+ aircraft) | High | Medium | Normal | Share high | Busiest hour (UTC) |
|---|---|---|---|---|---|---|
| 2025-06-13 (conflict) | 235 | 129 | 22 | 84 | 55% | 08:00, 16 of 17 observed cells high |
| 2023-10-16 (documented report) | 396 | 227 | 73 | 96 | 57% | 08:00, 16 of 23 high |
| 2023-09-18 (pre-event baseline) | 684 | 184 | 98 | 402 | 27% | 09:00, 15 of 40 high |
| 2026-11-20 (recent) | 324 | 44 | 48 | 232 | 14% | 07:00, 11 of 26 high |

What this changes in the design:
- **The replay will show real violet on every day**, so the "all hatching" problem is solved. Packs are small (see above).
- **A single hour does not separate event from quiet.** The busiest quiet hour (2023-09-18, 09:00) has 15 high cells, about the same count as the busiest event hour. What separates the days is the SHARE: 55 to 57% of observed cells high on event days against 14 to 27% on quiet days. So the strip under the slider should show, per hour, the share of observed cells that are high, and a day label should state the day's share ("55% of observed hexes high today; 14 to 27% on quiet days"). Raw counts alone would mislead.
- **Hero pair for the first demo:** 2025-06-13 against 2026-11-20 (55% against 14%, the widest gap). 2023-09-18 is a fairer "older quiet day" and still shows violet, which is the baseline problem in plain sight, and should be shown on purpose, with the caveat, not hidden.
- These shares are my measurement from the history store (a report-level rule at the cell level, not the aircraft-level validation harness). They are estimates of how the indicator behaves, not proof of interference, and the page must say so.

## Re-measured from the shipped packs (2026-11-25, replaces the table above for all UI copy)
The table above used report shares. The layer counts AIRCRAFT with one degraded aircraft discounted, and the key card counts region cells only, so the packs were measured that way (`node tools/gnss-research/measure-replay-packs.mjs`, rule in `src/layers/gnss/replay.js`; counts are distinct aircraft per UTC hour and cell, 5 or more aircraft to be observed, region box 29.3 to 33.5 N, 33.0 to 36.8 E). Estimates, not proof of interference:

| Day | Observed cell-hours | High | Medium | Normal | Share high | Most high cells in one hour |
|---|---|---|---|---|---|---|
| 2025-06-13 | 203 | 104 | 6 | 93 | 51.2% | 07:00, 13 of 13 |
| 2023-10-16 | 179 | 96 | 9 | 74 | 53.6% | 11:00, 10 of 23 |
| 2023-09-18 | 360 | 96 | 11 | 253 | 26.7% | 09:00, 11 of 23 |
| 2026-11-20 | 292 | 23 | 19 | 250 | 7.9% | 07:00, 4 of 23 |

What changed against the report-share table: the event and older quiet days barely move (51 and 54 against 55 and 57, 27 against 27), but the recent quiet day drops from 14% to 8%. The gap between 2025-06-13 and 2026-11-20 is therefore wider (51% against 8%). Single hours with a handful of observed cells can read 100% (for example 5 of 5), so the strip under the slider greys hours with fewer than 10 observed cells and the day label states the pooled share. The UI computes these numbers from the pack at run time; none is typed into a string.
