# GNSS history pipeline (phase 3) implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native execution; see `docs/DECISIONS.md`). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Turn a daily adsb.lol archive into a queryable store of ADS-B navigation-quality observations for the Israel region and a control region, reproducing the go/no-go numbers, so phases 4 to 7 (validation, confounders, MLAT check, spoofing) can query it.

**Architecture:** Node-only tooling under `tools/gnss-research/` (never imported by the browser app). A pure trace parser feeds a `node:sqlite` store kept in `C:\dev\data`, not in git. Aggregation to H3 res-4 cells reuses the app's own grid and band formula, so research and map agree.

**Tech Stack:** Node 26 (`node:sqlite`, `node:zlib`, `node:test`), `h3-js` (already a dependency).

**Spec:** `docs/superpowers/specs/2026-11-22-gnss-drone-map-design.md`; evidence: `docs/superpowers/specs/2026-11-22-gnss-go-no-go-report.md`.

## Global Constraints

- Raw archives, extracted traces and the SQLite store live in `C:\dev\data`; never commit them. Commit only code, small fixtures (under 50 KB) and result tables.
- Regions: Israel bbox from `src/config/region.js`; control 46 to 50 N, 7 to 15 E (a research constant in `tools/gnss-research/regions.js`).
- Classifier matches the app: NIC < 7 (except NIC 0 with NACp >= 10) or NACp < 8, DO-260 versions 1 and 2 only, type `adsb_icao` only (MLAT excluded, see `docs/DECISIONS.md`).
- Cell formula: `100 * max(0, bad - 1) / total` on H3 resolution 4 (`GNSS_H3_RESOLUTION`), unique aircraft per cell.
- Say "interference indicators", never "jamming" as fact.
- No em dashes in docs or output.

## Review Focus

- A trace file that is not valid gzip or JSON is skipped and counted, never a crash.
- A point with no detail block is not an observation (most points have none).
- Position time is `trace timestamp + point offset`, in UTC; an hour bucket must not slip across midnight.
- Running ingest twice on the same day must not double-count (idempotent).
- A cell with fewer than 10 aircraft is reported but flagged, never silently dropped.

---

### Task 1: Trace parser

**Files:** Create `tools/gnss-research/lib/trace.mjs`, `tools/gnss-research/lib/trace.test.mjs`, fixture `tools/gnss-research/lib/fixtures/trace-sample.json`.

**Interfaces:**
- Produces: `parseTrace(buffer: Buffer): {icao: string, baseTs: number, points: RawPoint[]} | null` (gunzip when gzip magic present, else plain JSON; null when unreadable). `observationsOf(trace): Observation[]` where `Observation = {icao, t: number (epoch s), lat, lon, altFt: number|null, type: string, version: number|null, nic: number|null, nacp: number|null}`; only points with a detail block carrying `nic` or `nac_p`.

- [ ] Write tests: gzip and plain buffers both parse; garbage returns null; a point without detail yields nothing; `t = baseTs + offset`; fields map `nac_p` to `nacp`, `alt_baro` or point altitude to `altFt` (point index 3, may be the string `ground`, which becomes 0).
- [ ] Run `node --test tools/gnss-research/lib/trace.test.mjs`; expect FAIL.
- [ ] Implement both functions. Point layout: `[offsetSec, lat, lon, alt, gs, track, flags, vrate, detail, type, ...]` (verified on the 2023-10-16 sample).
- [ ] Run; expect PASS. Commit "Add ADS-B trace parser".

### Task 2: Degraded rule

**Files:** Create `tools/gnss-research/lib/classify.mjs`, `classify.test.mjs`.

**Interfaces:** Produces `isDegraded({nic, nacp}): boolean`. Consumes `GNSS_NIC_THRESHOLD`, `GNSS_NACP_THRESHOLD` from `src/layers/gnss/records.js`.

- [ ] Tests (assertions): `{nic: 8, nacp: 9}` false; `{nic: 6, nacp: 9}` true; `{nic: 8, nacp: 7}` true; `{nic: 0, nacp: 10}` false (the NIC 0 exception); `{nic: 0, nacp: null}` true; `{nic: null, nacp: null}` false.
- [ ] Run; expect FAIL. Implement; run; expect PASS. Commit "Add degraded-observation rule".

### Task 3: SQLite store

**Files:** Create `tools/gnss-research/lib/store.mjs`, `store.test.mjs`.

**Interfaces:**
- Produces: `openStore(path: string): Store` (`':memory:'` allowed); `store.addDay(day: string 'YYYY-MM-DD', rows: Observation[]): number` (replaces that day's rows in one transaction, returns count: idempotent); `store.cellDay(day, region, {resolution = 4}): Cell[]` with `Cell = {cell, lat, lon, total, bad, percent, lowSample: boolean}` (`lowSample` when total < 10); `store.cellHour(day, region): {hour, cell, total, bad}[]`.
- Table `obs(day, region, icao, t, lat, lon, altFt, type, version, nic, nacp, degraded, cell)`; index on `(day, region, cell)`.

- [ ] Tests on an in-memory store: counts per cell; unique aircraft per cell (same icao twice counts once; bad if any observation bad); `percent = 100*max(0,bad-1)/total`; `lowSample` flag; `addDay` twice leaves the same counts; hour bucketing from `t` in UTC.
- [ ] Run; expect FAIL. Implement with `node:sqlite`; assign `region` and `cell` at insert using `regionOf` and `latLngToCell`. Run; expect PASS. Commit "Add GNSS observation store".

### Task 4: Ingest script

**Files:** Create `tools/gnss-research/regions.mjs`, `ingest-day.mjs`, `ingest-day.test.mjs` with a tiny fixture directory of 3 hand-made traces.

**Interfaces:** CLI `node tools/gnss-research/ingest-day.mjs <YYYY-MM-DD> <tracesDir> <storePath>`; function `ingestDay({day, tracesDir, store}): {files, skipped, observations}`. `regionOf(lat, lon): 'israel'|'control'|null`.

- [ ] Test: fixture of 2 valid traces plus 1 corrupt file returns `{files: 3, skipped: 1, observations: n}`; calling twice leaves store counts unchanged.
- [ ] Run; expect FAIL. Implement (walk `traces/*/trace_full_*.json`, parse, keep observations inside a region and of type `adsb_icao`, versions 1 and 2). Run; expect PASS. Commit "Add day ingest".

### Task 5: Reproduce the go/no-go

**Files:** Create `tools/gnss-research/report-day.mjs`, `reproduce.test.mjs` (skips with a message when `C:\dev\data\adsb-2023-10-16\x\traces` is absent).

**Interfaces:** `node tools/gnss-research/report-day.mjs <day> <storePath>` prints the table of `docs/superpowers/specs/2026-11-22-gnss-go-no-go-report.md` for that day.

- [ ] Run ingest on 2023-10-16 into `C:\dev\data\gnss-store.sqlite`; run the report.
- [ ] Reproduce test asserts (against the store): Israel cells with 10 or more aircraft and at least 10 percent flagged equals 54; control equals 0; both within the go/no-go report's numbers. If they differ, STOP and write the difference in `docs/STATUS.md` (do not edit the expected numbers to match).
- [ ] Commit "Reproduce the 2023-10-16 go/no-go from the store". Update `docs/STATUS.md`; mark phase 3 done.

---

## Self-review notes
- Spec goal 1 (history pipeline) maps to Tasks 1 to 5. Confounders, validation, MLAT and spoofing are later plans and read this store.
- The store keeps per-observation rows, not just cell aggregates, because phases 6 and 7 need positions and times.
- Unknown until implementation: whether point index 3 altitude is barometric in feet (the 2023 sample suggests so); Task 1 verifies against a real file before relying on it.
