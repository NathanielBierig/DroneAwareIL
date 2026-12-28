# Status (session handoff)

Last updated: 2026-12-25. One page on purpose: keep it short and move old detail to `docs/archive/`.

## Where things stand
- **The plan is issue 1** in GitHub Issues (spec: drone conditions map with GNSS interference as the lead layer, owner decisions of 2026-12-10). The work is split into tickets 2 to 15; check their state with `gh issue list --repo NathanielBierig/DroneAwareIL`.
- **Ways of working:** the owner approves every change, commit and push. The main session pushes; automatic pushing is off. Plain summaries, no em dashes.
- **Older handoffs** (2026-11-22 to 2026-12-02 sessions, owner questions, gotchas in full): `docs/archive/STATUS-HISTORY-2026-11.md`. Older to-do lists and the first roadmap are in `docs/archive/` too.

## Issues 115 and 117 (branch ticket/115-117-share-truth, not merged)
- A short share link carries the briefed spot and the recorded day with its hour. Replay rows show no live age; the loading text names no map provider; a searched town is briefed by its own name.
- Open: owner approval of the two new strings (see the pull request). Merge after pull requests 100 to 105 and 109.

## Tickets 73 to 78 (merged 2026-12-25)
- 73: during a replay the conditions card says it shows live conditions, not the replayed day.
- 74: zooming out ends over Israel. Cause: `limitZoomOut` overwrote the region lock's 602 km ceiling every frame. Fully zoomed out, a laptop map no longer pans.
- 75: official zone popups show the AIP edition, "snapshot" and "Consult NOTAM", also when folded (owner, 2026-12-25); so does the Help edition line.
- 76: nine visual fixes from the 2026-12-23 scan, among them the grey no-data wash (its colour was in the wrong units) and the dark briefing page.
- 77: Hebrew gaps, wording approved by the owner 2026-12-25; `src/i18n/hebrewScreens.test.mjs` looks for leftover English.
- 78: OpenSky removed; adsb.lol is the only flight source, so issue 71's gap is gone.
- 79 (merged 2026-12-25): the military id list at `/api/military` is no longer published. Not checked: a real phone, Safari.

## Scan fixes and Hebrew wording (merged 2026-12-25)
- Briefing footer links the AIP page the CAA named (`gov.il/en/pages/electronic-aip`), with a test (scan #17).
- Help: on a phone, History is in the bottom bar (scan #8).
- Hebrew says זיוף for spoofing everywhere (owner, 2026-12-25), with a test (scan #18).
- Orange zones: the OpenAIP generic zone is "Unnamed airspace" (was "Airspace (community data, unofficial)", so popups said unofficial twice); its meaning lines say "From community data, not an official source" instead of "Not confirmed by us" (scan #9).
- Hebrew: metres and kilometres as מ׳ and ק"מ everywhere (was a mix with Latin m and km); the click hint uses one form of address (בחרו); the credit line says וכן, not וגם.
- Still open from the 2026-12-23 scan: #5 (owner call on AIP wording in the short popup), #6 licence bullets split from their provider in Data attribution, #7 popup titles cut on phone, #10 replay card shows live data, #11 faint no-data wash, #12 phone sheet pill, #13 two GNSS scales in Layers, #14 Hebrew lines with English zone names, #15 empty recent days, #16 label collisions, #19 focus square, #20 Hebrew status chip clipped on phone, #21 briefing light theme. Fixed here too: #22 results page links the write-up on GitHub.

## Last upstream features removed, issue 69 (merged 2026-12-25)
- Gone, with code, UI, styles, tests, translations and docs: data centers, dams, sea marks, ski pistes, Stories, the scene director (scenes, recording mode, camera export), the Data Library, the cockpit view and its TR-3B toggle.
- Shared parts that stay, for kept features: aircraft tracking and the camera (click a plane, follow), the regional weather and news brief (Context panel), `/api/weather-effects` (tools server), Draw and Import, the share-link codec.
- Old share links open. Retired, never reused: layer tokens `q`, `d`, `6`, `7`, panel 7, field 29 (`docs/SHARE-LINK-FORMAT.md`, "Retired parts").
- The military filter still fails closed; `militaryHidden.test.mjs` is unchanged.
- First load (production build, 1440x900, English): compressed 4.73 MB to 4.55 MB, JavaScript 2.95 MB to 2.78 MB. The app's own main file: 3,282 kB to 2,766 kB (982 to 826 kB compressed). Most of the rest is Cesium.
- `scripts/qa-*.mjs`: 14 files left, 3 of them helpers (`browserEvidence`, `chrome`, `photo-stub`). Removed, with the owner's approval (2026-12-25): scripts that needed removed features, failed the same way on `main`, or could not pass in the cloud session (live feeds, a real GPU, whole-world camera moves). That includes the GNSS browser check; the GNSS unit tests stay. `git show edd12f116:scripts/<name>` brings one back. The developer-only hooks in the flights code that only those scripts used are gone too.
- Checked on production builds of this branch and of `main` side by side: 375x812, 846x1004, 1440x900, English and Hebrew, intro card, map, and a click on a (made-up) plane. Layout and computed styles match. Not checked: live feeds (blocked here), a real phone, the live site.

## Upstream layers removed, issue 68 (merged 2026-12-24)
- Gone, with code, routes, UI, tests, translations and docs: cameras, transport, vessels, satellites, launches, hazards, wildlife, air quality, radio, street level, recent imagery, local receivers, contacts, the military flights layer, voice and chat with OpenAI and Gemini, `pinokio/` and `prototype/`.
- Kept: the military classification. It still fails closed: `src/layers/flights/militaryHidden.test.mjs`.
- Old share links open. Removed layers and entity kinds are retired, never reused (`docs/SHARE-LINK-FORMAT.md`, "Retired parts").
- First load (production build, 1440x900, English): 8.64 MB to 4.52 MB; JavaScript 5.77 MB to 2.97 MB. A 4 KB height grid covers the region (`src/data/geoidRegion.json`); the 1.85 MB world grid loads only outside it. If `REGION_BBOX` grows, run `node scripts/build-geoid-region.mjs`.

## Pre-launch fixes, issue 67 (merged 2026-12-24)
- `/results.html` and `/briefing.html` follow the map's language (`?lang=`, then the stored choice), full Hebrew, right to left: `src/briefing/pageLanguage.js` plus `data-i18n` in the markup. `npm run i18n` now checks both pages. The Help link passes the language on. Names, licences and EASA/CAA titles stay as written.
- Utilities and Authoring panels are hidden everywhere (`region-focus.css`), so the phone Layers sheet shows the layer list alone. Hidden, not deleted: upstream code still looks for them (issue 68).
- Credit line (`side-dock.css`): has its own slot between the panels, wraps, and moves above the language button when the map is narrow. In Hebrew on a desktop the language button now sits at the bottom right of the map, as in English; it used to cover the layers dock.
- No more calls to `/api/openai/hud-summary/status` and `/api/realtime/debug-log` (403), or `/api/setup/status` from a built site (the 404). The server still blocks them. Provider Settings still works under `npm run dev`.
- `npm audit --omit=dev`: 0 (vue-i18n 11.6.0, dompurify 3.5.2, lockfile only).
- Checked on a production build behind a local proxy that adds Railway-like headers: 375x812, 846x1004, 1440x900 (also 320, 780, 1024), English and Hebrew, panels open and closed. Not checked: the live site, a real phone, live feeds (blocked here). Owner should read the new Hebrew.

## Intro card width (merged 2026-12-24)
- In a mid-size window (about 846 px wide) the layers dock and sidebar squeezed the intro card to about 220 px, so it wrapped and scrolled. Now the card slides left over the dimmed layers dock just enough to stay 360 px wide; with room to spare it still sits right of the dock. One CSS rule in `src/ui/styles/intro-card.css` (`.intro-layer` padding-left), guarded by a test.
- Measured in the local preview (card width): 846x1004 and 846x700 went from 222 px (Hebrew 206) to 360 px, and 846x700 no longer scrolls; 1024x768 350 to 360; 1440x900 and phones unchanged (380 and 351). English and Hebrew. 375x667 still scrolls by about 10 px, as before.

## Hebrew gaps, intro scrollbar, Unofficial everywhere, issue 66 (merged 2026-12-24)
- Hebrew: featured History days use the Hebrew date format (`featuredDateText`); the help key verdict words match the conditions card; the Layers zone source line is translated part by part, keeping the edition, gov.il link and "consult NOTAM"; community zone names and OpenAIP/OurAirports source lines are translated at display (`src/layers/droneAirspace/zoneText.js`), the official AIP source line stays as published; map and sidebar credit wording translated, names and licences kept; phones get their own hint ("Tap anywhere on the map", no side bar) and the loading or "load failed" chip sits under it.
- Intro card: dark, thin scrollbar (`color-scheme: dark`, translucent thumb).
- Unofficial (owner, 2026-12-23): orange zones say "Unofficial" / לא רשמי in the legend, help, popups, briefing tag, credits, README and the demo artifact. The OpenAIP generic zone name in the tool and the shipped zone file now says "unofficial". CSS class names stay `unconfirmed`.
- Checked: touched tests pass, `npm run i18n` complete; Hebrew at 375x812, 375x667 and 1440x900, and the intro card at 846x1004 and 846x700, in the local preview. Not tried on a real phone. Headless Chromium uses overlay scrollbars, so the dark bar was checked by computed style, not by eye.
- Data attribution list: now in the page language too and redrawn on a language switch (`bindDroneMapCredits`); English output is unchanged byte for byte. Provider names, links, licences, the AIP wording and the adsbdb route-data restriction stay as written.
- Open: (1) The adsbdb restriction stays in English on purpose (legal wording). (2) "Consult NOTAM" shows in English beside its Hebrew, as in the briefing.

## Feed error i18n test fix (merged 2026-12-24)
- `src/ui/feedErrorI18n.test.mjs` failed in Hebrew: it expected "503" in the Flights row, but b641313 (owner, 2026-12-21) shows an adsb.lol 429 or 5xx as "paused, retrying in a few minutes" with no status. Hebrew entry was correct. Test now checks the paused wording for 503 and that a 404 keeps its number. No app code changed.

## First-time intro card, issue 65 (merged and pushed 2026-12-23 as 4740c848b, live)
- New visitors see one card over the map: what the site is, the zone and GNSS hex looks, the verdicts, a folded "How to use it". Code: `src/ui/introCard.js`, styles `src/ui/styles/intro-card.css`. Colours come from the map (`droneAirspaceAccent`, `GNSS_VIOLET`, `SHARE_ALPHA`) and the help panel's `VERDICTS` (a test ties those to `briefing.css`).
- Shown until it is closed once (localStorage `droneaware:intro-seen:v1`): Got it, close, Escape, or by using the site (picking a spot, Layers, Help, History, the conditions sheet). Not modal; the language button does not close it. Not shown in an embedded map.
- With the other first-visit pieces: it waits for the loading screen; the click hint and the GNSS note hide while it is open and the hint shows after it; the guided walks only start when asked for; the upstream WelcomeView still never shows.
- Changed from the mockup: Stripes says "earlier today", without "no planes since", because the live small hexes are striped whether or not planes came later. Hebrew shows the verdicts in Hebrew, as the sidebar does. The card says "No-fly zones" and "Unofficial" (owner, 2026-12-22); since issue 66 the whole site says "Unofficial". Hebrew follows the mockup `he.html`; the owner may still change it.
- Checked: touched tests pass; phone 375x812 and 375x667 and laptop 1440x900, English and Hebrew. Not tried on a real phone. Shots in C:/dev/prototypes/intro-built.
- Live check 2026-12-23: shows on first visit, gone after Got it and reload, English laptop and Hebrew phone look right. The white scrollbar and the 6 Hebrew gaps found here are fixed on the issue 66 branch.

## CI on main (fixed 2026-12-24)
- CI had been red since 2026-12-21. It stopped at the formatting check, before any test ran. Fixed: formatting, the package ownership list (`scripts/package-boundaries.json`) and the plugin order test (visitor-stats). Run `npm run format:check` and `npm run check:boundaries` before a push.

## Cockpit CSS test fix (merged 2026-12-24)
- `cockpitBodyClasses.test.mjs` failed on main since 4bdbc3a: the intro card hid itself with `body:is(..., .cockpit-mode, ...) .intro-layer`. The rule was right (only matches `<body>`), but the test only accepts `body.name`. CSS now lists `body.name .intro-layer` per class; test unchanged. Open choice: teach the test `body:is(...)` instead.
- Full `npm test` on main (cloud, Node 22): 3 real failures, `viteBuild.test.mjs` (visitor-stats plugin from 841819b not in the pinned order), `feedErrorI18n.test.mjs` (he: "paused" text from b641313 has no 503) and this one. 34 more cancelled tests in cctvVegvesen, buildRailPathsCli, osmFeaturesRoute, places are Node 22 only (all pass on Node 24). `docs/KNOWN-TEST-FAILURES.md` not updated yet.

## Phone layout, issue 64 (branch ticket/t64-phone-layout, 2026-12-22, not merged)
- Phone bar is Layers, Help (?) and History; Briefing and Search are off it (the sheets stay defined for upstream code). The real ? and History buttons sit in the bar, so their behaviour is unchanged.
- Language button on a phone: small, top left, one tap switches English/Hebrew. Desktop keeps the menu.
- Map credit line at the top of the screen on a phone, small and still, only its links tappable (OpenStreetMap policy: always visible). The hint, replay banner and cards start under it.
- The ? pulses once after the map loads (not with reduced motion). Page and map use 100dvh; the bar pads by the safe area.
- Checked: touched tests pass; 375x812 and 375x667 in English and Hebrew, with a replay and a card, and desktop, in the local preview. Not tried on a real iPhone. Shots in C:/dev/prototypes/t64-phone-shots.

## Street map, thin stripes, blue ? (merged 2026-12-22)
- Owner approved after a laptop, phone and before/after demo. Zoomed in to about a city (outline level 11 on a laptop, 10 on a phone, owner's pick after two demos), the outline map draws OpenStreetMap's tiles in the owner's "D" look (inverted, black; E and F kept in `STREET_LOOKS`); a failed tile falls back to the plain outline. GNSS striped hexes: soft stripes over a light tint that fades zoomed in, thin outline, and the pattern repeats more as you zoom so stripes stay thin on screen. Help (?) button is accent blue.
- Checked: touched tests pass; looked at phone and desktop sizes locally with a copy of live GNSS data. Not tried on a real phone.
- Open: (1) Speed on phones: each street tile is about 14 ms of main-thread work on the dev PC once loaded (a phone will be slower). If fast zooming stutters, the cheaper route is a separate OSM layer recoloured on the GPU with Cesium's layer brightness, contrast, saturation and hue. (2) OSM tile policy read and recorded in `docs/sources.md` (no bulk or offline use; heavy use can be blocked). (3) The switch levels are `STREET_MIN_LEVEL` in `src/maps/streetDetail.js`. (4) Next: phone layout bugs the owner found (language button, credits line, bottom bar).

## UX review fixes (2026-12-14)
- Merged into local `main` in eight groups (`git log --first-parent`), owner approved; **not pushed**. Full tests: 0 failures; build passes; English and Hebrew load. The version before is tagged `v0.4.1-pre-ux`.
- CAA: the owner emailed them on 2026-12-11 about going public (issue 3). Until the written answer, only the owner gets the site password.
- Not tried on a real phone. In a narrow desktop window (under about 1100 px) the quiet-day GNSS note slides under the layers panel.
- Covers the 15 review findings plus the purple-layer plan (`docs/superpowers/specs/2026-12-14-gnss-three-days-design.md`).
- Open: place names still sit under the GNSS hexes (needs a label layer). Some OSM places have no Hebrew name and stay in English. The brief does not name the ceiling height under "well above".

## Rules that are easy to miss
- **Official AIP zones** come with written conditions from the Civil Aviation Authority of Israel (2026-11-29): every official zone shows its AIP edition, that it is a snapshot, the link to the latest official AIP and "Consult NOTAM". Tests guard that wording. Never copy the AIP remarks text. Keep the edition current with `node tools/zones/fetch-aip-areas.mjs --check`.
- **Nothing goes public** before a new email to the CAA and their written answer: see `docs/PUBLIC-RELEASE-CHECKLIST.md`.
- Hard rules (no military units, empty is not clear, forecasts labelled, awareness only) are in `CLAUDE.md`.

## How to start
- `npm ci`, then `npm run dev` (http://localhost:4173; the map takes 20 to 30 s to load). Briefing page: `/briefing.html`.
- Single test file: `node --test --import=./build/registerVue.js <file>`. `npm test` runs everything and ignores a file argument.
- Test gate: no new failures beyond `docs/KNOWN-TEST-FAILURES.md` (the spec counts 20 today; that file still says 16 and needs a re-measure).
- Raw data lives outside the repo in `C:/dev/data/` (GNSS store, OSM, AIP, OpenAIP, OurAirports, Natural Earth, logs).

## Gotchas
- Commit with explicit paths (`git commit -m ... -- <files>`). Several sessions share the main checkout; ticket work goes in its own worktree.
- Every new UI string needs its Hebrew entry in `src/i18n/locales/he.json` (`npm run i18n` checks).
- `build/allowedHosts.js` forbids wildcard hosts on purpose. Do not loosen it.
- Never kill all node processes; the owner may have a dev server running. The laptop is low on memory: stop servers when done.
- Never scrape DJI, the ICD map or the AIP. Record every new source in `docs/sources.md` first.

## Where things live
- Briefing: `briefing.html`, `src/briefing/`. Weather: `src/sources/`, `server/providers/`.
- GNSS: `src/layers/gnss/`, `src/app/layers/gnss.js`, replay days in `src/data/gnss-replay/`, research and validation in `tools/gnss-research/`, results in `docs/VALIDATION.md`.
- Zones: `tools/zones/`, `src/data/zones/`, `src/layers/droneAirspace/`. Region constant: `src/config/region.js`.
- Sources: `docs/sources.md`. Decisions: `docs/DECISIONS.md`. Designs and plans: `docs/superpowers/`.
