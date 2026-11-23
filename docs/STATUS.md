# Status (session handoff)

Last updated: end of the 2026-11-23 session (a second session; the 2026-11-22 notes below still apply). The machine clock says JST but is really UTC+2 (Israel time).

## Read this first
- **What this is:** a private, drone-focused OSINT map of Israel and its borders. Core idea: GNSS interference indicators from ADS-B, tested against documented events. Around it: weather (METAR, TAF, wind), a Go/No-Go briefing, and zone overlays on the God's Eye View map. Rules are in `CLAUDE.md` (no military positions, empty is not clear, forecasts labelled, repo private).
- **State:** everything is committed and pushed to the private fork (`NathanielBierig/osint-drone-map`, branch `main`). Working tree was clean at the end of the session.
- **Next session in one line (corrected by the owner at the end of the 2026-11-22 session):** make the REAL map app the main experience, interactive and alive (live flights moving over it, a flight tracker, zoom and scroll, opens in the main window), and get the data from the other drone no-fly maps (DJI FlySafe, the ICD map) INTEGRATED into it as layers, not linked. The data-terms conflict is the first thing to settle. Details below.


## 2026-11-23 session: what changed (read first)
- **Front door done.** A bare URL (`http://localhost:4173/`) now opens the real map over the region with flights and GNSS on (`src/homeViewBoot.js`, `src/config/homeView.js`; a test keeps it equal to the briefing "Open the map" link). Verified in Chrome: live flights over Israel, GNSS hexes, orange airport zones.
- **Upstream clutter hidden** by CSS only (`src/ui/styles/region-focus.css`): Stories promo and button, "keys waiting" chip, CCTV and Street level rail items. Verified in Chrome.
- **Flight tracker already exists** upstream and works: click an aircraft and the app follows it with photo, route (for example ETM to TLV), live age, trail, cockpit view. No new panel was needed; it only needed the front door.
- **Zone click card was a real bug, now fixed and verified live.** The pick id was parsed with `split(':')[0]`, which broke on zone ids that contain a colon (`ourairports:LLBG`). Fixed with `zoneIdFromPickId` (test added). The card shows tier, source, as-of date and "not for flight planning".
- **OpenAIP route built, NOT run.** `tools/zones/fetch-openaip.mjs` (key from the `OPENAIP_API_KEY` environment variable only), `tools/zones/openaipZones.mjs` (converter, 9 tests), merge step in `tools/zones/build-region-zones.mjs`. Everything from OpenAIP is orange. Restricted, danger and prohibited areas lose their names ("Restricted area (community data, unconfirmed)"). Needs the owner's free key (openaip.net, profile, API Clients). The type, unit and datum enums are from the docs and unverified until a real response is seen. Israel coverage still unconfirmed.
- **Official layer search (2026-11-23): nothing downloadable.** No CAAI download found. The nature reserve layer is only an embedded Govmap view; the Nature and Parks Authority offers a request form (not sent, outward-facing, owner decision needed). Details in `docs/ZONE-SOURCES-RESEARCH.md`.
- **Tests:** full run on this machine, 16,361 tests, 17 failures = the 16 known plus the known load flake (`mcpPanelKey`). Targeted runs after later changes passed: index.html tests (476), stylesheet tests (435), drone airspace (28), zones tools (21). FINAL full run at the end of the session: 16,374 tests, 16 failures, exactly the 16 known (log: C:devdata	est-run-2026-11-23b.log). Gate met.
- **Layer renamed** to "Drone Airspace Zones" in all 13 locales (my translations; a native reader should check ar, he, ja, zh-CN). `scripts/load-openaip.ps1` is the one-paste key loader (asks for the key hidden, never saved).
- **Not done:** Map mode plus click-a-spot Briefing panel (design still DRAFT, not approved), phone width and light theme checks (the browser window cannot be resized), Codespaces boot (config reads correct, cause unknown without the owner's symptom).

## Questions for the owner (one at a time)
1. Get the free OpenAIP key, then run `$env:OPENAIP_API_KEY='...'; node tools/zones/fetch-openaip.mjs` and `node tools/zones/build-region-zones.mjs`. Or paste the key and I run it (the key stays in the environment, never in the repo).
2. Approve the map-first design doc (`docs/superpowers/specs/2026-11-22-map-first-zones-design.md`) so the click-a-spot Briefing panel can be built.
3. Nature and Parks Authority data: send their request form for the boundaries, or skip.

## See it
- App: `npm ci`, `npm run dev`, open http://localhost:4173 (the map takes 20 to 30 s to boot). Briefing: `/briefing.html`. Its "Open the map" button opens the region view with zones, flights and GNSS on.
- **Standalone preview page (Claude artifact, private to the owner):** https://claude.ai/artifact/FT3RDzZE64M92u398fwDqv . One page, no server: a clickable region map (coastline, 16 airport zones, aircraft dots) plus the real briefing engine running on a FROZEN snapshot (2026-11-22 11:57 UTC). Click any spot or pick a place, switch aircraft class and altitude. Verified in Chrome: the Tel Aviv verdict flips GO to CAUTION when the class changes to FPV. Not tested live: clicking arbitrary map spots, phone width, light theme. Owner feedback: it looks solid but it is a frozen preview, not the interactive, alive map with a flight tracker that was the goal (see "Owner feedback"). Source in `tools/artifact/`; output in `docs/demo/artifact/`. Refresh: start `npm run dev`, then `node tools/artifact/make-snapshot.mjs http://localhost:4173 docs/demo/artifact/snapshot.json <natural-earth-dir>` (needs `ne_50m_land.geojson` and `ne_50m_lakes.geojson`, public domain, from github.com/nvkelso/natural-earth-vector), then `node tools/artifact/build-artifact.mjs`, then republish `docs/demo/artifact/index.html` with `snapshot.json` alongside.
- No hosted live site. Private cloud option: https://codespaces.new/NathanielBierig/osint-drone-map (owner only). The owner could NOT open the map there; cause unknown (see Known issues).
- Static dated examples that open without a server: `docs/demo/*.html`. Evidence write-up: `docs/VALIDATION.md`. Method and limits: `README.md`, `docs/BRIEFING.md`.

## Next session: goal and plan
**Owner feedback at the end of the 2026-11-22 session (read this before the plan below):**
1. **The standalone artifact page is not the product.** The owner looked at it and said it "looks pretty solid", but the main goal was for the map to be **interactive and alive**: flights flying above the map, a **flight tracker** included, zoomable and scrollable, **opening in the main window**. That is the real app (the Cesium globe, `npm run dev`), which already has a Live Flights layer, aircraft tracking and the GNSS and zones layers. The artifact is a frozen preview only. Next session: make the real app the front door (flights on by default, a visible flight tracker panel, smooth start) and fix how the owner opens it (the Codespaces boot problem is still unexplained).
2. **Link-outs were not what was wanted.** I added links to the ICD map, DJI FlySafe and the AIP in the briefing page footer, the README and the artifact. The owner meant the **data from those maps integrated into our map** (as drawn layers), not links. Treat the links as a stopgap.
3. **The constraint, stated plainly so it is not lost:** integrating that data is what their terms forbid. DJI's terms ban automated extraction and framing and it has no API. The ICD map says "do not copy" and is watermarked. The Israeli AIP forbids copying or storing without written consent from its publisher. The owner chose not to send permission requests (decision above), so this needs a fresh decision from the owner next session. Lawful ways to get the same zones on the map: the official layers the ICD page says can be downloaded from the Civil Aviation Authority and the Nature and Parks Authority sites (terms unread, links not found), OpenAIP (CC BY-NC 4.0, free key), OurAirports (done), or permission from the owners. I will not scrape or copy those maps without an explicit, informed decision from the owner.
**Goal:** "integrate something like the two NFZ maps" (DJI FlySafe https://fly-safe.dji.com/nfz/nfz-query and the ICD map https://www.icd.org.il/noflyzones) and do more extensive map work.
**Hard constraint (read `docs/ZONE-SOURCES-RESEARCH.md`, `docs/DJI-ZONES-RESEARCH.md`):** DJI's terms forbid automated extraction and it has no API; the ICD map says "do not copy" and is watermarked; Israel's AIP forbids copying or storing without written consent from its publisher (Mapa). So we link out to them and build equivalent layers from permitted sources.
**Order I would do it in:**
1. Housekeeping: run the full suite in the background (see Tests), start the dev server, open the map link, confirm the 16 orange buffers and the legend.
2. Owner decisions are made (see Open decisions): B for military-linked official restriction areas (while private), and no written permission request.
3. Integrate no-fly data into our map as layers. The owner wants the data inside the map, not links (see the feedback above). Start with the sources that are allowed (official downloads if they can be found and their terms read, OpenAIP with a free key, OurAirports done), and settle with the owner what to do about DJI and the ICD map given their terms. Our own red tier stays empty until an official source we may use is found.
4. Mirror the ICD legend categories with permitted data: airports and helipads (blue; OurAirports done), airspace limits (orange; OpenAIP with a free key, CC BY-NC 4.0), nature reserves (green; check the Nature and Parks Authority open-data terms), official restrictions (red; only after consent). DJI "yellow" stays a link-out. Add per-category toggles, a legend per category, a source and date on every zone, and a staleness label.
5. Grey "no data" areas, so empty is never read as clear (hard rule: no-fly data outside Israel is "no data").
6. Map-first UI: Map mode plus a click-a-spot Briefing panel (design: `docs/superpowers/specs/2026-11-22-map-first-zones-design.md`; reuse `briefPlace` in `src/briefing/page.js`).
7. Polish: rename the layer (still "Prohibited & Restricted Airspace"), hide upstream UI noise (CCTV, Street level, Stories promo, "12 keys waiting"), check phone width and the light theme, fix the Codespaces boot.

## Done (this project so far)
- **Evidence (phases 3 to 7):** history pipeline `tools/gnss-research/`; 13 days in `C:\dev\data\gnss-store.sqlite`; validation harness and report. Pooled recall on documented Tel Aviv FIR events 74.2% (16 Oct 93.1%, 25 Oct 57.6%); Europe control 1 of 2,368; Jammertest contrast is a null result; Israel on non-event days flags 53.3%, so the indicator is high there all the time (event-day excess +20.9 points). MLAT check is a documented negative result. HDOP deferred.
- **Weather (phase 8):** METAR, TAF (forecast-labelled, expired TAF is no data) and Open-Meteo wind at 10/80/120/180 m with 10 m gusts, behind cached fixed-point proxies (`server/providers/`). Terms in `docs/sources.md`.
- **Briefing (phase 9):** rules engine, 6-hour FORECAST outlook capped at CAUTION, aircraft classes (FPV, Small quad, Large multirotor, Small fixed-wing, Large UAV) with per-class wind, gust and GNSS rules (`src/briefing/profiles.js`), tick-scale gauges, class matrix, HUD styling, snapshot script `scripts/briefing-snapshot.mjs`. Class limits are my inference from published ratings (`docs/AIRCRAFT-LIMITS-RESEARCH.md`), owner approved.
- **Safety:** the aircraft filter fails closed until the military list has loaded and is under 15 minutes old. A missing wind value is no data, never calm.
- **Map zones:** the existing `drone-airspace` layer is visible and on in the map link, fed by `/api/drone-airspace` from `src/data/zones/regional-zones.geojson` (16 civil scheduled airports, 5 km indicative buffers, orange "Unconfirmed zone", OurAirports public domain, no military-named airfields). Legend shows "Official restriction 0". Rebuild with `node tools/zones/build-region-zones.mjs`. Checked in Chrome: orange buffer over Ben Gurion with live aircraft inside it.
- **Hosting:** `.devcontainer/` for Codespaces (Node 24, `npm ci`, dev server on start, exact allowed host only, never a wildcard).
- **Research recorded:** `docs/ZONE-SOURCES-RESEARCH.md`, `docs/DJI-ZONES-RESEARCH.md`, `docs/AIRCRAFT-LIMITS-RESEARCH.md`; decisions in `docs/DECISIONS.md`.

## Open decisions (owner)
1. **DECIDED (2026-11-22): option B.** Official published restriction areas may be drawn even where they cover military-linked sites (the Kirya example), shown only as "restricted area" with source and date, never unit names, positions, movements or operations. The owner said "especially while this is private", so this applies only while the repo is private and must be revisited before it is ever made public. `CLAUDE.md` hard rules now carry this exception. The loader still excludes military-named airfields and restricted, danger and prohibited categories; next session may add them from permitted sources, as "restricted area", with an official source for red and an unofficial one for orange.
2. **DECIDED (2026-11-22): no written permission request.** The owner wants to "piggy back off an existing" no-fly map instead. CORRECTED at the end of the session: the owner meant integrating the data from existing maps into ours, not linking or embedding (see "Owner feedback" above). Caveats: the ICD map is already embedded as a Google My Map on the ICD page and says "do not copy" (embedding keeps their layers, watermark and attribution, but whether other sites may embed it is unverified); DJI's terms forbid framing or mirroring, so DJI is link-out only. Do not scrape or copy layers from either.
3. Can a forecast ever reach NO-GO? Currently capped at CAUTION. With the 15 kt gust threshold most preset places read CAUTION; consider the thresholds or the 6 h horizon.
4. Archive licence: CC0 notice in the adsb.lol tar vs ODbL in `CLAUDE.md` (reconcile before publishing derived data).

## Known issues and unverified
- **Codespaces:** the owner could not open the map; the cause is unknown (the port link, first start, or host check). The owner will try https://codespaces.new/NathanielBierig/osint-drone-map again and report what they see; start the next session by asking for that (open the forwarded address from the PORTS tab; if blank, `cat /tmp/dev-server.log` in the codespace terminal). The container build and `npm ci` on Linux were never run (Docker daemon was off). Ask for the exact symptom or the creation log. Open the forwarded address from the PORTS tab, not the `localhost` label.
- **Zone click card:** the popup did not appear on two clicks in the live browser. It is unit-tested only.
- Not checked: the new gauges and chips at phone width and in the light theme.
- Translations: "Official restriction" and "Unconfirmed zone" are mine; the longer legend blurb is English in every locale (listed in `src/i18n/same-as-english.json`). A native reader should check ar, he, ja, zh-CN.
- Trinity wind figures come from a reseller copy of the brochure; DJI manuals were not read; OpenAIP Israel coverage and rate limits are unverified.
- The military filter relies only on the registry identity list (the flights record has no `dbFlags`). An aircraft missing from that list is not hidden.

## Tests
- Gate: no failures beyond the 16 known ones (`docs/KNOWN-TEST-FAILURES.md`: heights 1, internals 1, contract 4, unboundCamera 10).
- Last full run (16,355 tests) had 18 failures: the 16 known, plus `gpuIcons.test.mjs` (passes alone, load flake) and `previewServing.test.mjs` (my zones route plugin was named wrongly; fixed afterwards, passes alone). **Re-run the full suite first** (`npm test`, about 25 to 30 minutes, run it in the background).
- Targeted batches passed at the end: briefing, droneAirspace layer, server providers, i18n, config, tools. `npm run build` and `node scripts/smoke-region.mjs` pass.

## Gotchas
- **Shell:** long bash heredocs with backticks or apostrophes break. Write files and patch scripts with the file tool (scratchpad), then run them. Node on Windows reads `/tmp` differently from bash.
- **Git:** commits push on a delay. Check `git ls-remote origin refs/heads/main` against `git rev-parse HEAD`. `gh` lacks the `codespace` scope (owner runs `gh auth refresh -h github.com -s codespace` if needed).
- **i18n:** every new `msg()` string needs all 13 locales. Traditional Chinese is generated (`npm run i18n -- --zh-hant`); use `--prune` for unused keys.
- **UI-kit scan** (`src/ui/kit/viewControls.test.mjs`): no hand-built controls in script under `src/`. Static HTML in the root `.html` files is fine (the aircraft chips live in `briefing.html`).
- **Running single tests:** bare `node --test <file>` works for most files, but a few (for example `src/tooling/applicationHtml.test.mjs`) fail with "Unknown file extension .vue" because they need the project's loader. That is not a regression: they pass in the full `npm test`. `npm test` ignores a file argument and runs everything.
- **Hosts:** `build/allowedHosts.js` forbids wildcard hosts on purpose. Do not loosen it.
- **Browser tool:** the first navigation to a new URL sometimes does not land (retry); the window cannot be resized; the map needs 20 to 30 s.
- **Processes:** a plain `vite` process was already running before the session (probably the owner's dev server). Never kill all node processes.
- **Data terms:** never scrape DJI, the ICD map or the AIP. Record every new source in `docs/sources.md` with terms, limits, date and verified yes/no before use.

## Where things live
- Briefing: `briefing.html`, `src/briefing/` (engine, profiles, render, page, chips, inputs, CSS). Weather: `src/sources/`, `server/providers/`.
- Zones: `tools/zones/`, `src/data/zones/regional-zones.geojson`, `server/providers/regionZones.js`, `src/layers/droneAirspace/`, `src/config/visibleLayers.js`.
- Evidence: `tools/gnss-research/`, `docs/VALIDATION.md`. Region constant: `src/config/region.js`.
- Plans and designs: `docs/superpowers/specs/`, `docs/superpowers/plans/`. Roadmap: `docs/ROADMAP.md`.
- Raw data (outside the repo): `C:\dev\data` (GNSS store, OurAirports CSV, logs). `C:\dev\data\adsb-2023-10-16` holds a 1.8 GB tar that is safe to delete.
