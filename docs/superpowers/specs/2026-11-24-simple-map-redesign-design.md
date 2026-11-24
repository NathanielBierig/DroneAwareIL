# Simple map redesign (design doc, short)

Date: 2026-11-24. Status: DRAFT, waiting for owner approval. Nothing in this doc is built yet.

## Intent
The owner finds the current map hard to read and ugly. They want a super simple map, picture-like, basic detail, no satellite, with the briefing menu beside it. Reviewed in Chrome on 2026-11-24 with a throwaway mockup (not in the repo); the owner picked the "vector outline map" and liked it.

## Goals
- Israel plus a small margin fills the left half of the screen. The menu is the right half. Light, clean look.
- Base map: pale land, white sea, thin borders, 6 city names, country names. No roads, no satellite, no tiles.
- Zones in two clear tiers only: red (restricted or prohibited) and orange (caution). Overlapping zones of one tier merge into one outline. Airport rings show only when zoomed in. Thin outlines, almost no fill.
- Aircraft icons small (about 9 px).
- Gaza drawn red and dashed, labelled "unverified", until a citable source exists.

## Hero feature: how GNSS interference looks (owner priority, 2026-11-24)
The owner wants this to be what stands out: flight conditions and GNSS interference indicators, not just another no-fly map. Keep the project light ("not that deep"): new drawing style on data we already have.
- **Own colour family.** Zones already use red and orange, so interference uses violet: light violet = medium, deep violet = high. Nothing else on the map is violet.
- **Patterns for the blanks.** Uses the existing coverage states (`src/layers/gnss/coverage.js`): `observed` (5 or more aircraft in 30 min), `sparse`, `no-data`.
  - Solid violet fill: high level. Lighter fill with dots: medium.
  - Grey diagonal hatch: sparse (some aircraft, too few to call clear).
  - Faint cross-hatch: no data (nobody flying there).
  - Plain (no fill) only where observed and low. The legend says "observed, normal", never just "clear".
  - Patterns also keep it readable without relying on colour alone.
- **Words:** "possible interference indicators". Never "jamming" or "spoofing" as fact (CLAUDE.md).
- **Stress test (my concern):** the validation found Israel flags about 53 % on quiet days. If colour shows only the level, the map is violet most of the time and nothing stands out. Version 2 (optional): a second cue for "unusual compared with this area's normal", from the 13 days in `C:\dev\data\gnss-store.sqlite`. Version 1 ships first.
- **Conditions in the menu stay prominent:** wind, gusts, visibility, ceiling and GNSS tiles next to the verdict, as in the mockup.

## Non-goals
- No hosting or public site in this step (publishing is the last milestone; see below).
- No new analytic layers. The GNSS layer is untouched.
- No satellite imagery, no street map.

## Anti-goals (a failure even if it "works")
- Presenting Gaza (or any zone) as official fact without a named, dated source.
- Any military unit, position or operation on the map.
- A map that looks calm because data is missing. Empty is not clear.

## Constraints (from CLAUDE.md and research)
- Base data: Natural Earth 50m, public domain (`docs/sources.md`). No provider, no key. This removes CARTO and its clause 9.e (military end uses) and the exposed key.
- Zone colours: red and orange as the owner set them. The wording must match: red band, card tag and source text must all say the same thing (community data, not official). CLAUDE.md still says community zones stay orange; the owner should update that rule.
- Label forecasts as forecasts. Show "Awareness only, not for flight decisions."
- Repo stays private. Keys never committed. Big data outside the repo.

## Research result on Gaza (2026-11-24, honest version)
I did NOT find a citable source saying Gaza is closed to civil flight.
- EASA's active Israel information note (2026-11-16) is advice only and, in what I read, does not name Gaza.
- The Israel CAA "Current situation" page (updated 2026-06-09) says the Tel Aviv FIR is open to civil traffic and does not name Gaza.
- The CAA Online Maps terms say quoting with the source named is fair use, so citing a section is fine IF we find one. Copying data is not.
So Gaza shows as red dashed with the label "Owner-declared, unverified". If the owner has a specific AIP section or notice, name it and we cite it.

## Approaches considered (how the base map is drawn)
1. **Vector outline map (chosen by owner).** Natural Earth land and borders drawn live. Crisp at any zoom. Trade-off: needs the app's flat mode to draw it well; some work.
2. Static picture backdrop. Simplest, but blurry up close.
3. Light third-party tiles. Looks familiar but busier, needs new terms checked.

## What is left to the builder (my calls, correctable)
- Region box: about 29.3 to 33.5 N, 32.3 to 37.9 E (estimate; Israel plus margin). One constant in `src/config/region.js`, then regenerate `src/data/zones/zoneCoverage.js` with `tools/zones/build-coverage.mjs`.
- How to draw the vector base inside the Cesium app (GeoJSON entities versus a pre-rendered high-resolution image). Try the vector first, fall back to the image if it is slow.
- Merge method for overlapping zones, and the zoom level where airport rings appear.
- Remove the CARTO route and key use, and update the tests that pin the map list (`carto-dark` has hidden dependents: voice aliases, cable globe-stack list; grep a sibling id).

## Build order (after approval, test first, small commits)
1. Region constant and coverage rebuild.
2. Vector base map, replacing `map=carto-dark` as the home map.
3. 50/50 layout (map left, menu right), remove empty floating panels.
4. Zone tiers, merge, airport rings on zoom, wording aligned.
5. Small aircraft icons.
6. Gaza label and legend.
7. Docs: `docs/sources.md`, `docs/STATUS.md`, README screenshot.
8. Full test run in the background, compare to the 16 known failures.

## "More data": candidates from research (owner picks, none built yet)
- EASA advisory line in the briefing: one dated, linked line per country (Israel 2026-11-16, Lebanon, Jordan). Cheap, citable, advice only.
- Cite the CAA GNSS advisory (2024-07-25) as the official background for the GNSS layer.
- Compare our GNSS hexes with GPSJam / Flightradar24 (same method). Link-out and a written comparison only. Our own finding stays: the indicator is high in Israel on quiet days too.
- Observed wind and gusts from Israel Meteorological Service stations. Needs a token from IMS and terms I could not read; asking for a token is the owner's call.

## Publishing (last milestone, owner decision later)
GitHub Pages is static only and cannot run the flights, weather and zone proxies. A real live site needs a small hosted server, and it would be the first public thing in the project. Before that: OpenAIP is non-commercial (CC BY-NC 4.0), the repo stays private unless the owner decides otherwise, and CLAUDE.md's military-site exception was granted "while private".
