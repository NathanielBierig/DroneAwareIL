# Status (session handoff)

Last updated: 2026-11-22 01:20 local

## Done
- CLAUDE.md, ROADMAP, sources, DECISIONS, design doc (pre-approved), go/no-go report (GO).
- Phase 1 Task 1: `src/config/region.js` (bbox constant) plus tests.
- Phase 1 Task 0: `npm test` runs on Windows (batched, all batches run); `inputOwnership` test path fix.
- Phase 1 Task 2 and the hard-block part of Task 3: `src/config/visibleLayers.js`, `LayerLifecycle` options `visibleLayerIds` and `blockedLayerIds`, wired in `src/app/data.js`. Only flights, gnss-integrity, wind, weather-radar show in the panel; military, military-awareness and military-installations cannot be enabled.
- Test baseline: 15,936 tests, 16 known pre-existing failures plus 1 flaky (`docs/KNOWN-TEST-FAILURES.md`). Gate: no new failures.

## Next
- Plan `docs/superpowers/plans/2026-11-22-gnss-drone-map-phases-1-2.md`: Task 4 (default camera frames the region, default-on layers are flights and gnss-integrity), Task 5 (`scripts/smoke-region.mjs`), then Task 6 (low-altitude non-military flights filter) and Task 7 (coverage "no data" cells).
- Then phase 3 (history pipeline): write its plan first.

## Open questions
- Archive licence: CC0 notice in tar vs ODbL in CLAUDE.md.
- Day A event: Incheon NOTAM RKRR Z1401/25 (paper date unconfirmed) or Jammertest.
- Does the flights record keep `dbFlags`? (Task 6 must check before writing the military filter.)
- Raw data on disk: `C:\dev\data\adsb-2023-10-16` (tar 1.8 GB plus extracted 1.8 GB). Safe to delete the tar.
- Loop jobs: hourly `0e2d1b9f` and one-shot `05023568` (4:35 am); both stop at 09:00 local.
