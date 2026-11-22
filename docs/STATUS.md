# Status (session handoff)

Last updated: 2026-11-22 03:05 local

## Done
- CLAUDE.md, ROADMAP, sources, DECISIONS, design doc (pre-approved), go/no-go report (GO).
- Phases 1 and 2 complete (plan: `docs/superpowers/plans/2026-11-22-gnss-drone-map-phases-1-2.md`):
  - region constant and start view over the region (`src/config/region.js`, `src/camera.js`)
  - layer allowlist and military hard block (`src/config/visibleLayers.js`, `LayerLifecycle` options)
  - low-altitude civil-only flights filter, applied in `constructCatalog.js`
  - GNSS coverage view: observed, sparse, no-data (`src/layers/gnss/coverage.js`, opt-in `coverageBbox`); legend strings translated in all locales
  - smoke script `node scripts/smoke-region.mjs`; `npm run build` passes
- Windows test fixes: `npm test` batched and runs all batches; `inputOwnership` path fix; `tools` is now a unit-test root.
- Test baseline (full suite, 15,976 tests): only the 16 known pre-existing failures (`docs/KNOWN-TEST-FAILURES.md`) plus one flaky race. Gate: no new failures.
- Phase 3 done: history pipeline in `tools/gnss-research/` (trace parser, SQLite store via `node:sqlite`, ingest, resumable fetch-day). The 2023-10-16 go/no-go reproduces exactly from the store.
- Phase 4 harness done: `tools/gnss-research/validation/` (events table with dated sources, Wilson and Newcombe intervals, evaluator, report renderer, runner). Run: `node tools/gnss-research/validation/run.mjs C:/dev/data/gnss-store.sqlite docs/VALIDATION.md`.
- Phase 5 (partial): Kp space-weather check and a disturbed-day sensitivity run. HDOP deferred (no verified free historical almanac).
- Phase 6: documented negative result, zero MLAT points over Israel (`docs/superpowers/specs/2026-11-22-mlat-cross-check-feasibility.md`).
- Phase 7 analysis done: position-jump detector, attractor persistence, jamming-like vs spoofing-like cross-tab. First finding (16 Oct 2023): 28 impossible jumps over Israel (23 aircraft) vs 5 in 1.27 M pairs in the control; 21 endpoint events from 17 aircraft cluster at 32.0 N 34.9 E (near Ben Gurion). A place, not a cause.
- Background job: `C:devdataetch-batch2.log` is fetching 12 adsb.lol days (25 Oct, Jammertest 18 to 22 Sep, baseline 13 to 15 Sep, post 25 to 27 Sep) into `C:devdatagnss-store.sqlite`; about 17 minutes per day, resumable.

## Next
- When the fetch batch finishes: run the validation runner, commit `docs/VALIDATION.md` with the real numbers, and check the Jammertest contrast and Israel September baseline honestly (a null result is fine).
- Phase 8: thin weather (METAR/TAF from AviationWeather.gov, Open-Meteo wind), server-cached; verify terms and limits in `docs/sources.md` first.
- Phase 9: Go/No-Go briefing (pure rules engine first, then a panel or page), always with "Awareness only, not for flight decisions."
- Deferred: default-on layers at startup (needs a browser check); show military-registry freshness in the UI; MLAT check in a dense-MLAT region (stretch).

## Open questions
- Archive licence: CC0 notice in tar vs ODbL in CLAUDE.md.
- Day A decided: Jammertest 2023 (Incheon dropped, unverifiable). Open: NOTAM or airspace coordination for Jammertest; whether prod-1 tars hold extra aircraft.
- A native reader should review my translations of the two new legend strings (ar, he, ja, zh-CN especially).
- Does the flights record keep `dbFlags`? (Task 6 must check before writing the military filter.)
- Raw data on disk: `C:\dev\data\adsb-2023-10-16` (tar 1.8 GB plus extracted 1.8 GB). Safe to delete the tar.
- Loop jobs: hourly `0e2d1b9f` and one-shot `05023568` (4:35 am); both stop at 09:00 local.
