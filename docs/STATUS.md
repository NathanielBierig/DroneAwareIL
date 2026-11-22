# Status (session handoff)

Last updated: 2026-11-22 02:15 local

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
- Phase 3 plan written: `docs/superpowers/plans/2026-11-22-gnss-history-pipeline-phase-3.md`. Task 1 (trace parser, `tools/gnss-research/lib/trace.mjs`) done.

## Next
- Phase 3 Task 2 onward: degraded rule, SQLite store (`node:sqlite`), ingest script, reproduce the 2023-10-16 go/no-go (54 hot Israel cells, 0 control) from the store.
- Then phase 4: validation harness (plan first). Needs a Day A event decision (see open questions).
- Deferred: default-on layers at startup (needs a browser check); show military-registry freshness in the UI.

## Open questions
- Archive licence: CC0 notice in tar vs ODbL in CLAUDE.md.
- Day A event: Incheon NOTAM RKRR Z1401/25 (paper date unconfirmed) or Jammertest.
- Does the flights record keep `dbFlags`? (Task 6 must check before writing the military filter.)
- Raw data on disk: `C:\dev\data\adsb-2023-10-16` (tar 1.8 GB plus extracted 1.8 GB). Safe to delete the tar.
- Loop jobs: hourly `0e2d1b9f` and one-shot `05023568` (4:35 am); both stop at 09:00 local.
