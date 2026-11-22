# Status (session handoff)

Last updated: 2026-11-22, about 09:10 JST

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
- Phase 8 complete: METAR, TAF (forecast-labelled, expired TAF is no data) and Open-Meteo wind at 10/80/120/180 m with 10 m gusts, all server-cached behind fixed-point proxies. Terms read and recorded in docs/sources.md. Smoke script: all six probes return 200.
- Validation report now also shows Israel on non-event days: 53.3% of cell-days flagged (487 of 914), so the indicator is high there all the time; event-day excess is +20.9 points (95% CI +12.0 to +28.5). Control jump rate display fixed (0.00015%). Duplicate bullet removed.
- Briefing (phase 9) now reads the TAF and wind as a FORECAST-tagged outlook for the next 6 hours, capped at CAUTION (a forecast alone never gives NO-GO; design choice, easy to change). A missing wind value is no data, never calm (bug fixed). 87 briefing tests pass; live Tel Aviv run returned CAUTION from forecast gusts of 17 kt.
- README explains the fork: method, results, limits, run commands.
- The briefing "Open the map" link is now a share link (region view, flights and GNSS on), guarded by `src/briefing/mapLink.test.mjs` so it cannot drift from the region constants. Two dated static briefing snapshots live in `docs/demo/` (script: `scripts/briefing-snapshot.mjs`).
- Aircraft class profiles built (design: docs/superpowers/specs/2026-11-22-aircraft-profiles-design.md, plan: docs/superpowers/plans/2026-11-22-aircraft-profiles.md): five civil classes with per-class wind and gust limits and GNSS rule (FPV caution, others no-go), wind and gust tick-scale gauges with observed and forecast markers, class matrix, chips selector, HUD styling (style reference: Envato HUD700 preview, nothing copied). 130 briefing tests; checked by eye in Chrome at desktop width. Same live weather gives FPV CAUTION and small quad GO.
- Limits are my inference from published manufacturer ratings (docs/AIRCRAFT-LIMITS-RESEARCH.md); owner approved the table. Trinity figures are from a reseller copy of the brochure; DJI manuals not read.
- Codespaces config added (.devcontainer/): Node 24, npm ci, dev server on start, exact allowed host only. Verified locally that the exact forwarded host gets 200 and others 403. NOT verified: the container build and npm ci on Linux (Docker daemon was not running). Link: https://codespaces.new/NathanielBierig/osint-drone-map (private, owner only). Idle stop is a GitHub account setting (default 30 min).
- Map zones working (2026-11-22): the existing drone-airspace layer is visible and on in the briefing map link, fed by /api/drone-airspace from src/data/zones/regional-zones.geojson (16 civil airport buffers, orange "Unconfirmed zone", 5 km indicative, public-domain OurAirports). Checked in Chrome: Data Layers shows Live Flights, Prohibited & Restricted Airspace (16, Official restriction 0, Unconfirmed zone 16) and GNSS Integrity all ON; the orange buffer draws over Ben Gurion with live aircraft inside it. 628 targeted tests, i18n complete, build passes.
- Research done: DJI geo zones NOT usable (terms forbid automated extraction); ICD map is link-out only (copyright, do not copy); Israeli AIP is PDF and forbids copying or storing without written consent from the publisher (Mapa); OpenAIP is CC BY-NC 4.0 but needs a free key (not integrated). Notes: scratchpad zone and DJI research files, summarised in docs/sources.md.
- Full suite re-run after all of this session's changes (TAF, wind, briefing forecast, README): 16286 tests, 16254 pass, 16 fail, 16 skipped. The 16 failures are exactly the known ones by file (heights 1, internals 1, contract 4, unboundCamera 10). Gate met.
- Aircraft filter now fails closed until the military list has loaded and is under 15 minutes old (commit 0e9dbcc90). 31 targeted tests and the build pass. Full suite after the change: 16231 tests, 16199 pass, 16 fail, 16 skipped. The 16 failures are exactly the known ones by file (heights 1, internals 1, contract 4, unboundCamera 10). Gate met.
- Fetch batch complete: all 12 days ingested (about 4 min per day, not 17). Store holds 13 days: 09-13,14,15,18,19,20,21,22,25,26,27, 10-16, 10-25.
- Phase 4 numbers committed in docs/VALIDATION.md: pooled recall 92/124 = 74.2% (CI 65.8 to 81.1); 16 Oct 93.1%, 25 Oct 57.6%; control false positives 1/2368; precision 98.9% (sample dependent, stated as such). Jammertest contrast is a NULL result: test 1/35 vs baseline 0/26, difference +2.9 points (CI -10.2 to +14.5). The Ben Gurion jump cluster from 16 Oct did not recur on 25 Oct, so it is one day, not a persistent place.

## Next
- Phase 10 left: fresh-clone check (npm ci, doctor, dev, build on a clean checkout), a demo (screenshots or short clip of the briefing and the coverage view), the one-page limits write-up as a standalone file.
- Decide: should a forecast be able to reach NO-GO? Currently capped at CAUTION.
- Open the Codespaces link once and confirm it boots; if the container build fails, send me the log.
- Owner decision still needed: zones covering military-linked sites (Kirya example). Option A civil only (current default) or B allow official published restriction areas as "restricted area" with no unit details (needs CLAUDE.md wording change, owner to confirm).
- Red tier: send a written request for permission and GIS layers to the aviation authority and the AIP publisher (the ICD page says layers are downloadable from the authority and the Nature and Parks Authority sites; links not found). Draft the email on request.
- Zones next: OpenAIP with a free key (orange), a grey no-data layer, rename the layer, click-for-card checked live (the card did not appear on two clicks in the browser, only unit-tested), Cyprus zones if a source is found.
- Map-first UI not built yet: Map mode plus a click-a-spot briefing panel (design in docs/superpowers/specs/2026-11-22-map-first-zones-design.md).
- Codespaces: the owner could not open the map; cause unknown (the port link, the first start, or the host check). Needs the exact symptom or the creation log.
- Translations of "Official restriction" and "Unconfirmed zone" are mine; a native reader should check them. The longer legend blurb is English in every locale (listed in same-as-english.json).
- Not yet checked: the new gauges and chips at phone width and in the light theme; temperature and rain checks per class (published ranges are in the research notes).
- Note: with the 15 kt gust threshold, forecast gusts make most preset places CAUTION (live run 2026-11-22: 6 of 7 CAUTION, Be'er Sheva NO DATA with no forecast or station within 60 km). Consider whether the thresholds or the 6 h horizon are too jumpy for a demo.
- Browser check done (Chrome, desktop width, 2026-11-22): the briefing page renders with the CAUTION verdict and FORECAST tags. The main map boots from the share link `#v=2&lat=32.25&lon=34.75&alt=814630&pitch=-90&l=f.3&lo=f.e.1_k.o.n` (flights and GNSS on), frames the region, and shows faint hexagon tiles over sea and coast. Boot takes 20 to 30 s with "Initializing photorealistic world". NOT yet confirmed: that those hexes are the GNSS layer (Data Layers panel not opened), phone width (window would not resize).
- Strip candidates seen on the map UI: dock still lists CCTV and Street level, a "GEV Stories" promo shows on load, and "Power up, 12 keys waiting" with Cesium ion branding. The allowlist hides layers, but these upstream UI pieces remain. Decide what to hide (the hard rule is about military data, so this is polish).
- Deferred: default-on layers at startup (needs a browser check); show military-registry freshness in the UI; MLAT check in a dense-MLAT region (stretch).

## Open questions
- Archive licence: CC0 notice in tar vs ODbL in CLAUDE.md.
- Day A decided: Jammertest 2023 (Incheon dropped, unverifiable). Open: NOTAM or airspace coordination for Jammertest; whether prod-1 tars hold extra aircraft.
- A native reader should review my translations of the two new legend strings (ar, he, ja, zh-CN especially).
- Answered: the flights record does not keep `dbFlags` (no use anywhere in `src`). The military filter relies only on the military registry identity list, polled every 60 s and trusted for 15 min (fail closed). Residual risk: an aircraft missing from that list is not hidden, so its completeness matters.
- Raw data on disk: `C:\dev\data\adsb-2023-10-16` (tar 1.8 GB plus extracted 1.8 GB). Safe to delete the tar.
- Loop jobs: hourly `0e2d1b9f` and one-shot `05023568` (4:35 am); both stop at 09:00 local.
