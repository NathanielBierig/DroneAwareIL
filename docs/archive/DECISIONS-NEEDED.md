# Decisions needed from the owner (one page, 2026-11-25)

Answer with the numbers, for example "1 yes, 2 A, 3 keep, 4 yes, 5 blue and undof". Each line has my recommendation first. Nothing below is built until you answer; everything you already approved is built and tested.

## Quick answers (a word each)
1. **Replay of event days (the hero feature).** Build it as drafted in `specs/2026-11-25-gnss-replay-design.md`? Recommend: **yes**, with the four days 2025-06-13, 2023-10-16, 2023-09-18, 2026-11-20 and compare mode in phase 2. Why it matters: with live data the GNSS layer is all hatching, so today the hero feature shows nothing.
2. **Red zone wording.** Legend says "Official restriction", the zone card says "Unconfirmed", the source line says "not an official restriction", while you count OpenAIP as official enough for red. Recommend **A: say "Restricted area" on the legend and card, and keep the source line "OpenAIP community data"** (honest and consistent with red = restricted). B: keep "Official restriction" everywhere and change the source line. C: leave as is.
3. **Gaza dashed outline.** Recommend **keep** until real Gaza zones exist, then revisit. (Remove is also fine.)
4. **Advisory lines** (EASA and Israeli CAA, dated and linked, see `specs/2026-11-25-advisory-lines-design.md`). Recommend **yes**, the four lines in the draft, cheap and credible.
5. **Reference lines** (see `specs/2026-11-25-reference-lines-design.md`). Which lines? Recommend **Blue Line and UNDOF only, and only after a licensed source is verified**. Also OK for me to read the ACSS and UN terms pages (read-only)? Recommend **yes**.

## Needs an action from you
6. **OpenAIP key** for Lebanon, Syria and Sinai zones. Free, openaip.net, profile, API Clients. Then run `scripts/load-openaip.ps1` in the repo (it asks for the key hidden and never saves it). Coverage there may be thin, and a neighbour only leaves the grey area with at least 5 zones.
7. **Delete the old CARTO key line** in the git-ignored `.env` (`CARTO_BASEMAPS_KEY`). CARTO is removed from the app.
8. **Native check of translations** I wrote: Arabic, Hebrew, Japanese, Simplified Chinese (legend row, layer names, Gaza and zone toggles).

## Not blocked, FYI
- A fresh look at the sidebar half and the zone card needs a browser window wider than 701 px; the tool here cannot make one.
- The README screenshot is the old dark-map one and needs a wide window to refresh.
- Full test suite: 16,577 tests, only the 16 known failures plus one known flaky test.
