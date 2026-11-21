# Decisions (my calls, newest last)

Format: date, decision, reason. The owner may overrule any of these.

- 2026-11-22: Archive source for history is adsb.lol globe_history (free, covers 2023-03-10 onward). Reason: only free archive reaching the documented Oct 2023 events.
- 2026-11-22: Day A is a lower-confidence adsb.lol event, not Denver 2022. Reason: Denver predates the archive; OpenSky access adds hours for one validation point.
- 2026-11-22: Same-day control region (Alps / southern Germany / Austria, 46 to 50 N, 7 to 15 E) instead of a calm day. Reason: cancels date and space-weather effects.
- 2026-11-22: Exclude MLAT-positioned points from the classifier. Reason: NIC 0 by default; they added 30 control cells at 2% or more in the go/no-go.
- 2026-11-22: Research scripts live in `tools/gnss-research/`, raw data in `C:\dev\data`. Reason: reproducible without committing large data.
- 2026-11-22: Auto-push hook is local-only (`.claude/settings.local.json`, git-ignored). Reason: `.claude/` is ignored upstream.
- 2026-11-22: Execution method is native (me, this session), plan written just-in-time per phase pair. Reason: owner said "build through the phases" and is asleep; later phases depend on earlier results.
- 2026-11-22: Hide layers with a visible-layer allowlist at the presentation seam plus a hard block on military ids at `setEnabled`, not by removing catalog entries. Reason: `CONTROL_LAYER_IDS` in `src/app/catalog.js` requires several layers to exist or boot fails.
- 2026-11-22: The military block list is injected into `LayerLifecycle` (`blockedLayerIds`, empty by default) and always passed by `src/app/data.js`, with a source-scan test guarding the wiring. Reason: upstream tests use `military-awareness` as their standard hidden-coordinator fixture and enable it, so a global block broke 100+ of them.
- 2026-11-22: Fixed upstream Windows test problems rather than skipping them: `npm test` command-line length (batched, runs every batch) and `inputOwnership.test.mjs` path separators. 16 other upstream failures are recorded in `docs/KNOWN-TEST-FAILURES.md`; our gate is no new failures.
- 2026-11-22: Commit gate per small commit is targeted tests plus `check:boundaries` and `format:check`; the full `npm test` (about 9 minutes) runs after every couple of tasks and before STATUS handoffs. Reason: keeps commits small and frequent without 9 minutes of waiting each; any regression is caught within two tasks.
- 2026-11-22: "Default-on layers" (enable flights and gnss-integrity at startup) is deferred out of Task 4. Reason: upstream starts every layer off, and verifying startup state needs a real browser; it becomes a task after the smoke script (Task 5) shows a browser is available.
- 2026-11-22: Start view is the region centre (32.25 N, 34.75 E) at 815 km, computed by `regionFramingHeightM` (flat-Earth estimate, 60 degree view, 1.3 margin).
- 2026-11-22: Military classification for the aircraft filter uses the existing military registry (`isMilitaryIcao`), not `dbFlags`: `dbFlags` is not kept anywhere in normalization, and the registry polls its own feed whether or not the military layer is enabled. The registry is therefore a single point of failure for the military filter; if its feed is down, military aircraft could appear. TODO: show registry freshness in the UI (phase 10).
- 2026-11-22: The region filter is an injected `acceptObservation` option on the flights layer (null by default), not a hard-coded filter, so upstream flights tests keep their arbitrary coordinates.
- 2026-11-22: Low-altitude ceiling is 10,000 ft (3,048 m) baro, or ellipsoid altitude when baro is absent; ground aircraft are accepted; unknown altitude is rejected. Reason: drone-relevant airspace awareness; configurable via `maxAltitudeM`.
- 2026-11-22: The region filter is applied in `constructCatalog.js` (the real app composition), not inside `createApplicationFlights`. Reason: `src/data/flights.js` builds a legacy default instance through that factory for tests; baking the filter in broke 7 upstream tests (FL350 aircraft outside the region). Found by the full-suite checkpoint, not the targeted gate.
