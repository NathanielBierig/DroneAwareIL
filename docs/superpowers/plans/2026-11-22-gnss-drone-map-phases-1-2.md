# GNSS drone map: phases 1 and 2 implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. (Execution method chosen by the owner's "build through the phases": native, in this session, logged in `docs/DECISIONS.md`.)

**Goal:** Reduce the upstream app to a GNSS and drone-airspace focused map over one bounding-box constant, with military layers provably off, then add a low-altitude crewed-aircraft view and a receiver-coverage view.

**Architecture:** Hide, do not delete, upstream layers: the catalog's control services require some layers to exist (`CONTROL_LAYER_IDS` in `src/app/catalog.js`), so removal breaks boot. A new config module holds the region and the visible-layer allowlist; the layer panel and agent read a filtered view of `DataLayerManager.getAll()`. Coverage derives from the existing GNSS cell totals.

**Tech Stack:** Vanilla JS ES modules, Vue panels, Cesium, h3-js, `node:test` (`*.test.mjs`).

**Spec:** `docs/superpowers/specs/2026-11-22-gnss-drone-map-design.md`. Roadmap: `docs/archive/ROADMAP.md`.

## Global Constraints

- Coverage bbox is ONE constant: south 29, north 35.5, west 32, east 37.5 (degrees).
- No military unit positions or movements: layer ids `military`, `military-awareness`, `military-installations` are never visible and never enabled.
- Empty data is never "clear": a cell with no aircraft is "no data".
- Say "interference indicators", never "jamming" as fact.
- Show "Awareness only, not for flight decisions." wherever a briefing or forecast appears.
- Run `npm test` and `npm run check:boundaries` before each commit; small commits (auto-pushed).
- Browser code cannot import Node or server modules (`scripts/check-import-directions.mjs`).
- No em dashes in docs or UI copy.

## Review Focus

- A point exactly on the bbox edge counts as inside; NaN or missing coordinates are outside, never a crash.
- An aircraft with unknown altitude is excluded from the low-altitude view, not shown as ground level.
- An aircraft flagged military by the registry OR by the feed's `dbFlags` bit 1 is dropped even if the other signal is absent.
- A shared-link or saved state that enables a hidden layer must not turn it on.
- A cell with zero aircraft in the window renders as "no data", not as nominal.

---

### Task 1: Region constant

**Files:** Create `src/config/region.js`, `src/config/region.test.mjs`

**Interfaces:**
- Produces: `REGION_BBOX` (frozen `{south, north, west, east}`), `inRegion(lat: number, lon: number): boolean`, `regionCenter(): {lat: number, lon: number}`.

- [ ] Write `region.test.mjs`: `inRegion(29, 32)` and `inRegion(35.5, 37.5)` are true; `inRegion(28.99, 35)` false; `inRegion(NaN, 35)` false; `inRegion(undefined, 35)` false; `regionCenter()` equals `{lat: 32.25, lon: 34.75}`.
- [ ] Run `node --test src/config/region.test.mjs`; expect FAIL (module missing).
- [ ] Implement `region.js` with the signatures above (inclusive edges, `Number.isFinite` guard).
- [ ] Run the test; expect PASS. Commit "Add region bbox constant".

### Task 0: Make `npm test` runnable on Windows (prerequisite, done)

Upstream's runner passes about 1,245 test paths on one command line and fails with ENAMETOOLONG on Windows. `chunkTestFiles` in `scripts/run-unit-tests.mjs` batches them (test: `scripts/run-unit-tests.chunk.test.mjs`). Committed with Task 1.

### Task 2: Visible-layer allowlist, military hard guard

**Files:** Create `src/config/visibleLayers.js`, `src/config/visibleLayers.test.mjs`; modify `src/data/lifecycle.js` `getAll()` (near line 2340): the row already has `showInTogglePanel`; set it to `entry.module.showInTogglePanel !== false && isLayerVisible(id)` so the panel, agent and embed hide the layer with no per-consumer filtering. Keep `src/app/layerPresentation.js` unchanged unless a consumer still lists hidden layers.

**Interfaces:**
- Produces: `VISIBLE_LAYER_IDS` (frozen Set), `HARD_BLOCKED_LAYER_IDS` (frozen Set of the three military ids), `isLayerVisible(id: string): boolean`, `filterVisibleLayers(rows: Array<{id: string}>): Array<{id: string}>`.
- Consumes: `DataLayerManager.getAll()` rows have an `id`.

- [ ] Write the test: allowlist is exactly `flights`, `gnss-integrity`, `wind`, `weather-radar`, plus ids added later by phases 2 and 8; every blocked id is absent from the allowlist; `filterVisibleLayers` keeps order and drops unknown ids; an id in both sets throws at module load (test by asserting the exported sets are disjoint).
- [ ] Run `node --test src/config/visibleLayers.test.mjs`; expect FAIL.
- [ ] Implement the module; wire `LayerPresentation` so `getLayers: () => filterVisibleLayers(this.manager.getAll())`.
- [ ] Check the other `getAll()` consumers (`src/agent/worldPacket.js`, `src/app/embed.js`) honour `showInTogglePanel`; if one does not, filter it with `isLayerVisible` and add an assertion.
- [ ] Run `npm test` and `npm run check:boundaries`; expect PASS. Commit "Hide non-GNSS layers behind an allowlist".

### Task 3: Hidden layers cannot be enabled by state

**Files:** Modify `src/data/lifecycle.js` `_setEnabledWithIntent` (near line 1158, the single enable seam: `UI`, voice and restore all pass through it; add `if (shouldEnable && HARD_BLOCKED_LAYER_IDS.has(layerId))` returning `{intentEpoch: null, promise: Promise.resolve(false)}` after the `entry` lookup); create `src/config/hardBlock.test.mjs`.

**Interfaces:** Consumes `HARD_BLOCKED_LAYER_IDS`, `isLayerVisible`.

- [ ] Write the failing test: restoring a state or share-link that enables `military` leaves it disabled; calling `setEnabled('military', true)` is a no-op that warns once.
- [ ] Run it; expect FAIL.
- [ ] Implement the guard at the single `setEnabled` seam so every path (UI, voice, link) is covered; hidden but not hard-blocked layers may be enabled programmatically but are not listed.
- [ ] Run `npm test`; expect PASS. Commit "Hard-block military layers from any enable path".

### Task 4: Default camera and defaults frame the region

**Files:** Modify the startup camera (see `src/app/startupCamera.test.mjs` and `src/camera.js` for the existing default); create or extend a test beside it.

**Interfaces:** Consumes `REGION_BBOX`, `regionCenter()`.

- [ ] Write a test that the default startup view center is within `REGION_BBOX` and its altitude frames the bbox (choose altitude from bbox width; assert center and that all four corners project inside the default frustum approximation used by the existing tests).
- [ ] Run; expect FAIL. Implement; run `npm test`; expect PASS.
- [ ] Set default-enabled layers to `flights` (low-altitude filter from Task 6) and `gnss-integrity` only. Commit "Frame the region on startup".

### Task 5: Boot smoke gate

**Files:** Create `scripts/smoke-region.mjs`.

- [ ] Script: start `vite` on a free port, GET `/` expects 200, GET `/api/gnss-integrity?lat=33&lon=35` expects 200 or a documented cooldown status, then stop the server and exit non-zero on any failure.
- [ ] Run `node scripts/smoke-region.mjs`; expect exit 0. Run `npm run build`; expect success. Commit "Add region smoke script". Update `docs/STATUS.md`, mark phase 1 done.

### Task 6: Low-altitude, non-military flights filter

**Files:** Modify `src/layers/flights/records.js` (record normalization) and add `src/layers/flights/regionFilter.js` with `regionFilter.test.mjs`.

**Interfaces:**
- Produces: `filterRegionAircraft(rows: Array<AircraftRow>, {maxAltitudeFt: number = 10000, requireKnownAltitude: boolean = true}): Array<AircraftRow>`; drops rows outside `inRegion`, with unknown altitude, above `maxAltitudeFt`, or military (registry flag or `dbFlags & 1`).
- Consumes: `inRegion`, the military registry's classification (read how `createMilitaryRegistry` marks a row before writing the test).

- [ ] Write tests for each Review Focus line above (edge point, unknown altitude excluded, military by either signal, above ceiling excluded).
- [ ] Run; expect FAIL. Implement the pure function; wire it where the flights layer builds drawn records. Run `npm test`; expect PASS. Commit "Filter flights to low-altitude civil aircraft in the region".

### Task 7: Coverage cells ("no data")

**Files:** Create `src/layers/gnss/coverage.js`, `coverage.test.mjs`; modify the GNSS layer's rendering (`src/layers/gnss/index.js`) to draw coverage.

**Interfaces:**
- Consumes: the GNSS snapshot cell list (`binGnssCells` output in `records.js`: each cell has total and bad counts).
- Produces: `coverageCells(cells, bbox = REGION_BBOX): Array<{cell: string, state: 'observed' | 'no-data', total: number}>` covering every H3 res-4 cell that intersects the bbox (use `polygonToCells`), `state` is `no-data` when total is 0 or absent.

- [ ] Write tests: bbox with no cells observed returns all `no-data`; a cell with total 3 is `observed`; total 0 is `no-data`; result has no duplicates.
- [ ] Run; expect FAIL. Implement; run; expect PASS.
- [ ] Draw `no-data` cells as hatched or grey with a legend entry "No aircraft seen: not the same as clear". Run `npm test`. Commit "Add receiver-coverage view". Update `docs/STATUS.md`, mark phase 2 done.

---

## Self-review notes
- Spec coverage: goals 6 and 7 (coverage, aircraft) map to Tasks 6 and 7; hard rules to Tasks 2 and 3; bbox constant to Task 1 and 4. Goals 1 to 5 and 8 belong to later phases and get their own plans at phase start (decision logged).
- Task 2 deliberately leaves the exact seam for agent and embed consumers to the implementer, who must grep for `getAll(`.
- Unknown until implementation: whether `dbFlags` is retained on normalized rows (Task 6 must check `server/providers/aircraft/` and `records.js` first; if dropped, add it to the record).
