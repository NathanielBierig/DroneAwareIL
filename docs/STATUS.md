# Status (session handoff)

Last updated: 2026-11-22 session end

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
- Phase 8 (METAR only, the roadmap fallback) and phase 9 (Go/No-Go engine, adapters, renderer, briefing page) are committed.
- Aircraft filter now fails closed until the military list has loaded and is under 15 minutes old (commit 0e9dbcc90). 31 targeted tests and the build pass. Full suite after the change: 16231 tests, 16199 pass, 16 fail, 16 skipped. The 16 failures are exactly the known ones by file (heights 1, internals 1, contract 4, unboundCamera 10). Gate met.
- Fetch batch complete: all 12 days ingested (about 4 min per day, not 17). Store holds 13 days: 09-13,14,15,18,19,20,21,22,25,26,27, 10-16, 10-25.
- Phase 4 numbers committed in docs/VALIDATION.md: pooled recall 92/124 = 74.2% (CI 65.8 to 81.1); 16 Oct 93.1%, 25 Oct 57.6%; control false positives 1/2368; precision 98.9% (sample dependent, stated as such). Jammertest contrast is a NULL result: test 1/35 vs baseline 0/26, difference +2.9 points (CI -10.2 to +14.5). The Ben Gurion jump cluster from 16 Oct did not recur on 25 Oct, so it is one day, not a persistent place.

## Next
- Report the Israel September baseline (accuracy flag rate on 13 to 15 and 18 to 27 Sep): not yet in VALIDATION.md.
- Fix the control jump rate display (shows 0.000%, real rate about 0.00015%) and the duplicated bullet in the "What this does and does not show" section.
- Phase 8 beyond METAR (TAF, Open-Meteo wind) if time allows; verify terms in docs/sources.md first.
- Phase 10: polish, README, demo, final write-up.
- Deferred: default-on layers at startup (needs a browser check); show military-registry freshness in the UI; MLAT check in a dense-MLAT region (stretch).

## Open questions
- Archive licence: CC0 notice in tar vs ODbL in CLAUDE.md.
- Day A decided: Jammertest 2023 (Incheon dropped, unverifiable). Open: NOTAM or airspace coordination for Jammertest; whether prod-1 tars hold extra aircraft.
- A native reader should review my translations of the two new legend strings (ar, he, ja, zh-CN especially).
- Does the flights record keep `dbFlags`? (Task 6 must check before writing the military filter.)
- Raw data on disk: `C:\dev\data\adsb-2023-10-16` (tar 1.8 GB plus extracted 1.8 GB). Safe to delete the tar.
- Loop jobs: hourly `0e2d1b9f` and one-shot `05023568` (4:35 am); both stop at 09:00 local.
