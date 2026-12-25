# Known test failures on Windows (pre-existing, not ours)

Measured 2026-11-22 on Node 26.13.1, Windows 11, on clean upstream `HEAD` (stashed our changes and ran each file alone).

| File | Failures | Likely cause |
|---|---|---|
| `src/render/contract/contract.test.mjs` | 4 | not investigated |

Total 16. Gate for our work: no NEW failures versus this list. Fixed on the way: `src/data/inputOwnership.test.mjs` (path separators), and `npm test` itself (command line too long on Windows; now batched, and it runs every batch).

Flaky under full-suite load (passes alone, with and without our changes): `src/tools/mcpPanelKey.test.mjs` "concurrent malformed-file repairs return the same persisted key".

**Fix awaiting a Windows check (2026-12-25, issue 69).** Seen again on Windows, about 1 run in 5 even alone: two keys instead of one. Likely cause, not proven: Windows can answer `EPERM`, `EACCES` or `EBUSY` while another process deletes the repair lock or reads the key file, and `repairKey` in `server/mcp/panelKey.js` only retried `EEXIST`. It now retries those codes inside the same two-second deadline and then reports the real error. New tests inject the codes; they fail on the old code. Keep this entry until the test has passed many times in a row on Windows.

Also flaky under full-suite load (added 2026-12-11): `src/data/analystEngine.test.mjs` "ranking 250k rows stays within a budget and yields to the page". It asserts the ranking takes under 400 ms; in the full run of 2026-12-10 it took 700 ms while other suites loaded the machine. Run alone it passes (69/69) on both `main` (2081f3363) and `ticket/ui-restyle`.

## Added 2026-11-29: four more that already fail on `b4633880c`, the commit this session started from
Found by the full-suite run of 2026-11-29 (log `C:/dev/data/test-run-2026-11-29.log`) and checked by running each file on that commit in a throwaway worktree. They come from earlier sessions' changes (the military block, the Bhote Koshi removal, the camera lock / region work), not from the GNSS window, base map, search or AIP work.

| File | Test | Likely cause |
|---|---|---|
| `src/data/aircraftEmergencyAnalyst.test.mjs` | the analyst can filter emergencies by source | the 2026-11-26 military block changed the tool's behaviour; the test was not retired |
| `src/data/layerStateTokenLedger.test.mjs` | an isolated valid two-character fixture round-trips an l field beyond the old 64-character cap | reserved tokens `h` and `z` after the Bhote Koshi removal; not investigated |
| `src/ui/rtlLayout.test.mjs` | the Space Missions counter reads as a number pair in right-to-left | a counter rule is missing from rtl.css; not investigated |
| `src/render/cesium/draw.test.mjs` | the GNSS layer draws its cells as ground fills that stay out of the pick pass | expects a ground primitive; none is drawn (cause not investigated, fails on the baseline too) |

Gate stays: no NEW failures versus this list and the table above (now 20 known, plus the `mcpPanelKey` flake).

## Fixed 2026-12-11: `src/render/unboundCamera.test.mjs` (10 tests)
Cause: its import walker built Windows paths (`src\render\...`) with `path.normalize` and compared them with posix constants, and it re-read and re-parsed every source file for every package entry (one test took 66 minutes, the file about 95). Now it uses posix paths and caches reads, parses, resolves and walks: 10/10 pass in about 7 seconds. A deliberately broken copy (wrong factory paths) still fails 4 tests, so the checks still bite. The same day, the same Windows path bug (a `\` path compared with a `/` constant) was fixed in `src/queries/heights.test.mjs` and `src/render/cesium/internals.test.mjs` (22/22 pass). Known failures are now 8: the 4 in `contract.test.mjs` (a different cause: "X is not declared in the contract") and the 4 in the 2026-11-29 table, plus the two load flakes.

## Fixed 2026-12-13 (ticket 28): the 8 above
Each file now passes alone. All four were stale tests; the app was right.
- `src/render/contract/contract.test.mjs` (4): TypeScript gives `/` file names, the test compared them with a `\` folder on Windows. Now both are resolved first. 7/7.
- `src/data/aircraftEmergencyAnalyst.test.mjs`: the military layer is never read (hard rule), so filtering by ADS-B source now expects no rows. 10/10.
- `src/data/layerStateTokenLedger.test.mjs`: already passed (8/8), fixed by earlier work; nothing changed.
- `src/ui/rtlLayout.test.mjs`: the `beat-index` counter was in the removed Bhote Koshi panel; the test now checks the Space Missions counter (`data-mission-index`) only. No CSS changed. 5/5.
- `src/render/cesium/draw.test.mjs`: the GNSS fill is drawn; the cluster icons now add their host first, so the test looks in every host, not only the first. 143/143.

## Left after the full run of 2026-12-13 (15, all new since 2026-12-11, not investigated)
Full log: `C:/dev/osint-wt/t28-fulltest.log`. The branch only changes tests, so these fail on `main` (82faee03c) too.
| File / test | Failures | What it says |
|---|---|---|
| i18n catalog test, "X catalog matches the code" for ar, de, es, fr, it, ja, pt, ru, sv, uk, zh-CN, zh-Hant | 12 | catalogs are missing new strings. Ticket 21 removes these 11 locales (and zh-Hant), so they go away when it merges; do not regenerate them here. |
| `src/data/analystEngine.test.mjs` "ranking 250k rows stays within a budget" | 1 | known load flake (took 1662 ms under the full run). |

Total now: 0 of the old 8; 14 new real failures plus the analystEngine flake (the mcpPanelKey flake passed this run).

## Fixed 2026-12-13 (ticket 29): two of the 15 above
Both were stale pins after ticket 26 removed the installations layer; the app was right.
- `src/contextSessionOrdering.test.mjs`: the installations search was the second Context exit route; Contacts is the only one left, so the test expects 1. 21/21.
- `src/firstRunExperience.test.mjs` voice TOOL SCHEMA: the layer's enum values, aliases and tool hint left the schema (31382 -> 31140). With the schema files from just before ticket 26 the old length and digest match again, so nothing else changed. New length and digest pinned. 39/39.

Left: the 12 locale catalog failures (go away with ticket 21) and the analystEngine load flake.
