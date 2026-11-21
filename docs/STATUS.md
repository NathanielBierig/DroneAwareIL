# Status (session handoff)

Last updated: 2026-11-22

## Done
- CLAUDE.md, `docs/ROADMAP.md`, `docs/sources.md`, `docs/DECISIONS.md`.
- Go/no-go test on 2023-10-16: GO. Report in `docs/superpowers/specs/2026-11-22-gnss-go-no-go-report.md`.
- Design doc written and pre-approved by the owner. Existing app smoke test: `npm run doctor` OK, dev server returns 200 on `/` and `/api/gnss-integrity`.
- Auto-push hook confirmed working.

## Next
- Phase 1: execute `docs/superpowers/plans/2026-11-22-gnss-drone-map-phases-1-2.md` Task 1 onward (region constant, allowlist, hard block, camera, smoke, then phase 2).

## Open questions
- Archive licence: CC0 notice in tar vs ODbL in CLAUDE.md.
- Day A event: Incheon NOTAM RKRR Z1401/25 (paper date unconfirmed) or Jammertest; check archive coverage and traffic first.
- Raw data on disk: `C:\dev\data\adsb-2023-10-16` (tar 1.8 GB plus extracted 1.8 GB). Safe to delete the tar.
