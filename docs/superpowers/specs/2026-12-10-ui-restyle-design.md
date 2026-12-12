# UI restyle: calm black-and-blue look, detailed map

Date: 2026-12-10. Status: approved 2026-12-10; step 1 revised the same day (CARTO swapped for a dark outline map), waiting for the owner's OK on that change. Branch `ticket/ui-restyle` (worktree `C:\dev\osint-wt\ui-restyle`).

## Why
The owner finds the right-hand panel, labels, popups, fonts and colours look "AI-made", cheap and hard to use. The map starts too far out, shows areas we do not measure, and has no roads or towns. This is a portfolio piece: it has to look serious and polished.

Reference: tavordigital.com (black, off-white text, Geist font, small 6px corners, solid white main button, one blue accent). Throwaway prototype the owner approved: `C:\dev\prototypes\ui-redesign\index.html` (black-and-blue theme chosen 2026-12-10).

## Approaches considered
1. **Restyle in place on Cesium (chosen by owner).** Keep the map engine, layers, timeline, tests. Change basemap, framing, theme, panel and popups in steps.
2. Rebuild on MapLibre like the prototype. Crispest result, but rewrites every layer and the tests, loses the 3D globe and Google 3D option. Weeks.
3. Colours and fonts only. Cheap, but leaves the confusing panel and empty map. Dropped.

## Goals
- Dark version of our own outline map (Natural Earth plus the OpenStreetMap towns and roads already in `src/data/basemap/osmDetail.json`), opening framed on Israel in the visible area left of the panel. NOT CARTO: it was removed on 2026-11-25 over its terms (s.14 no use to fly aircraft, s.9.e military end uses), see docs/DECISIONS.md.
- Black-and-blue theme: near-black surfaces, off-white text, one blue accent (#4f8cff), Geist for text, Geist Mono only for numbers, coordinates and times. Hebrew falls back to Noto Sans Hebrew.
- Right panel rebuilt to the prototype layout: search first, altitude and aircraft, white "Brief this spot" button, the Go/Caution/No-go verdict as the one standout, conditions as a quiet list, zones as rows with an Official/Unconfirmed tag and source folded away.
- Popups as small plain cards (coordinates, zones here, link to the briefing).
- No tiny tracked all-caps labels, no cyan glows, no corner brackets.

## Non-goals
- No engine change, no new data, no layout change of the timeline in this round.
- Cesium-drawn labels and entities keep their colours (CSS cannot reach them) except where listed.

## Must not change
- Zone meaning colours: red = official AIP, orange = unconfirmed. Go/Caution/No-go colours.
- AIP edition, "snapshot of that one edition", gov.il AIP link, "Consult NOTAM", "Awareness only, not for flight decisions", "an empty sky is not a clear sky", "interference indicators" wording. Tests guard these.
- Keyboard focus ring.

## Steps (each approved before it starts)
1. Basemap and framing: a dark palette for the outline map (`src/maps/outlineBasemap/draw.js`, one colour object), keeping the outline as the home map in `src/config/homeView.js`, and a tighter start view. No new data source, so no new terms. More road detail (secondary roads at high zoom) is a possible later step, inside the 600 KB budget.
2. Theme tokens and font: `src/ui/styles/foundation.css` tokens to black-and-blue, Geist via the existing Google Fonts link in `index.html`. Replace the hard-coded cyan (188 places in 31 files) with the token.
3. Right panel rebuild: `src/regionSidebar/*` and `region-sidebar.css`, to the prototype layout.
4. Popups and map overlays (zone card, hint, layer list).

## Left to the builder
Exact start altitude, spacing values, which old style rules to delete versus override.

## Checks
`npm test` stays at the baseline in `docs/KNOWN-TEST-FAILURES.md`. Before/after screenshots at desktop and mobile size.
