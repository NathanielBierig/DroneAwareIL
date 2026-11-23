# Map-first redesign with confidence-tiered zones: design (APPROVED by the owner 2026-11-23, with the two additions below)

Status: draft written 2026-11-22. The owner agreed the direction in chat (map is the main product, briefing is a panel, red and orange zones) and asked on 2026-11-22 for the map to be made to work within 90 minutes. Build step 1 (orange zones, red slot empty) was done under safe defaults: military-named airfields and restricted, danger and prohibited categories left out. Items marked OPEN still need an owner decision. The map-mode and briefing-panel UI merge is NOT built yet.

## Intent and why
The owner wants this to look and work like the God's Eye View map: a globe over Israel with some areas marked off, as many maps do. The map is the home screen. The Go/No-Go briefing becomes a point-on panel that opens when you click a spot. Most zones are fixed no-fly areas, not live data.

## Goals
- Two modes in one app: **Map** (explore) and **Briefing** (click a point, a HUD panel opens over the map with verdict, aircraft chips and gauges).
- Zone overlays on the existing Cesium map, in confidence tiers decided by the source, never by opinion:
  - **Red**: an official published restriction. Shows source and as-of date.
  - **Orange**: unconfirmed or community source. Labelled "unconfirmed".
  - **Grey**: no data here (so empty is never read as clear).
- Click any zone for a popup: name, tier, source, licence, as-of date, staleness label.
- A legend that always shows the three tiers. Interference hexes keep a different colour family so they are never mistaken for zones.

## Non-goals and anti-goals
- No live zone feeds in this step. No scraping of any site whose terms forbid it. No invented or traced zones.
- Never show a zone as red without a named, dated, licensed source stored in the data file.
- No military unit positions, force movements, arrows or operations (hard rule in CLAUDE.md).

## Constraints
- Reuse the existing app, layers and share-link state. No new mapping library.
- Zone data lives in the repo as small versioned GeoJSON with `source`, `licence`, `as_of`, `tier` on each feature, shown with a staleness label (same rule as reference lines). Big datasets stay in C:\dev\data.
- Attribution shown for each source (OpenAIP is CC BY-NC 4.0, non-commercial only, which matches this private project).
- Awareness notice stays: "Awareness only, not for flight decisions."

## Sources (see docs/sources.md and the research notes)
- Orange now: OurAirports airport positions as indicative radius circles (public domain), and OpenAIP airspace where it covers the region (CC BY-NC 4.0, community data; Israel coverage unconfirmed).
- Red: no usable official source yet. Israel's AIP (gov.il/he/pages/aip, updated 2026-11-10) is a PDF whose terms (read 2026-11-22) allow personal non-commercial viewing only and forbid copying, storing or redistributing without written consent from the publisher (Mapa). So hand-copying coordinates is NOT allowed without consent. The ICD page says official layers are downloadable from the aviation authority and the Nature and Parks Authority sites; the links were not found and the terms are unread. Next step: a written request for permission and for the GIS layers. Until then the red slot shows "no official data yet".
- ICD no-fly map (icd.org.il/noflyzones): three Google My Maps, copyright ICD, "do not copy", watermarked layers, last update 2025-12-19. Link out only, never copy its layers.
- DJI geo-zone data: OPEN, terms being researched. Not used until its terms are read.

## Approaches
1. **Zone layer inside the existing Cesium app, briefing as a click panel (chosen):** one app, matches the God's Eye View look, reuses the share-link state. 
2. A separate flat 2D map page: duplicates the app and loses the globe. Rejected.
3. Embedding the map inside the briefing page: wrong way round, the owner said the map is the main thing. Rejected.

## OPEN decisions for the owner
1. **Zones that cover military-linked sites (for example the Kirya in Tel Aviv).** The hard rule says no military unit positions. A published no-drone restriction is civil airspace information, but plotting it marks a military site. Options: (A) civil zones only (airports and published airspace), military-linked areas left out; (B) amend the rule narrowly to allow official published restriction areas even where they cover military sites, shown only as "restricted area" with no unit names, no positions of units, no movements. I recommend B only with those guardrails, but this is the owner's rule to change, and nothing will be built for it until they decide.
2. **Red source:** hand-copying from the AIP is ruled out by its terms. Send a written permission and data request to the aviation authority and the AIP publisher (draft available).
3. **DJI data:** use it, or not, once its terms are known.

## Left to the builder
Zone styling details, popup layout, how the mode switch looks, and where the click panel docks.

## Owner approval and additions (2026-11-23)
Approved. The owner will open it in a design tool once the features work. Two additions:
1. **Click-a-spot panel shows conditions in plain big words.** Clicking a place on the map shows weather, wind and the other key conditions as tiles: a BIG word (LOW, MEDIUM, HIGH for wind, gusts and GNSS interference; GOOD, REDUCED, POOR for visibility; CLEAR, CLOSE, TOO LOW for cloud ceiling) with the number small underneath and the limit smaller still. Words are relative to the chosen aircraft class. Missing data is NO DATA, never LOW or GOOD. BUILT on the briefing page (`src/briefing/levels.js`, `render.js`); the map click panel that reuses it is NOT built yet.
2. **Altitudes match what actually flies.** Each aircraft class has its own planned-altitude list, spread wide (large UAV up to 3,000 m, large fixed-wing up to 1,000 m, FPV up to 120 m). Wind now covers up to about 3 km above ground through Open-Meteo pressure levels (975, 950, 925, 850, 700 hPa, converted to metres above the site). A wind height too far from the plan is not used (no data instead of the nearest level). Above 180 m the page says the current wind report is a ground reading. BUILT. The altitude lists are my estimates of typical operating heights, not legal limits.

## Layout decision (2026-11-23)
The map is the front door with the conditions sidebar on the left, in the original HUD look (not Router's theme). The map itself should be a dark flat map like a transit map, not satellite. Built: sidebar and click-a-spot. Open: dark map source (needs a free CARTO key), zone toggles.
