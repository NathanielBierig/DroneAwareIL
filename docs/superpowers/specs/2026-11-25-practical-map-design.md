# Practical map: readable base, calm overlays, one key, Israel only (owner decisions in chat, 2026-11-25)

Status: decisions given by the owner after a first look at the site (his notes: grey hexes hide the map, no real key, globe and world search are leftovers, "this is an Israel-centric map, not a world map"). Built in small steps, test first, live check in Chrome after each.

## Owner notes (verbatim summary)
1. The grey hexes block the actual map. We need proper lines on the map so you can tell where you are. Nice design, not practical.
2. You cannot control the layers. There is no big key.
3. A lot is recycled from the old project and irrelevant: globe view, zoom-out, search by incident (Nepal flood). Israel only: it can zoom in but never moves to other parts of the world.

## Decisions (owner answers to my four questions)
- **Grey hexes:** "no data" and "too few aircraft" hexes become faint outlines only, no hatching and no fill. A small always-visible status line says how many hexes have enough aircraft ("GNSS coverage: 12 of 40 hexes have enough aircraft"), so empty is still never read as clear. Violet appears only where the data shows an indicator.
- **Base map detail:** main cities, borders and highways, minimal. Not every street.
- **Layer key:** one always-visible key card with a switch per layer and its colour or pattern.
- **Strip the fork:** in place, lock to Israel. Remove or hide globe view, world search, incident search, world layers and promos. Camera locked to the region box: zoom in and out inside it, no panning out of it.

## Build order (each step: failing test, code, live check, small commit)
1. **Hex look.** `src/layers/gnss/look.js` (`lookKind`, `createGnssLook`) and the legend chips: sparse and no-data become a hairline outline, normal stays outline-only, medium dots and high solid violet unchanged. Status line from the coverage numbers the layer already has.
2. **Key card.** One card listing: Zones (red restricted, orange other, grey no-data wash), GNSS indicators (violet), Aircraft, Airports, Weather where drawn, Advisories link. Each row has a switch and a swatch. Always visible on desktop, collapsible, on phone width a compact version.
3. **Lock and strip.** Camera limited to the region box plus a small margin, with a minimum and maximum height; globe and world controls hidden; world search results limited to the region (places in Israel and its margin); incident search removed; upstream promos, stories and world layers removed from the rail. The engine stays; this is hiding and locking, not a rewrite.
4. **Base map lines.** Main roads (highways), main cities with names scaled by zoom, borders and coast clearer. Needs a public-domain road source (Natural Earth roads, or OpenStreetMap main roads under ODbL): a file download, so the owner is asked first and the source is recorded in `docs/sources.md` before use.
5. **Replay UI** (phase 1 approved) follows this look: the day menu, hour slider, REPLAY banner and share strip live in the key card area, not as floating boxes.

## Honesty rules kept
- Empty data is not clear: the coverage status line is always visible, and zone areas outside the core area keep their grey wash (lightened, no hatching).
- Interference indicators, never "jamming" as fact. Awareness only, not for flight decisions.
- No military unit positions or movements. Highways and cities are civil reference only.

## Open
- Exact margin around the region for the camera lock (default: the region box plus about 0.3 degrees).
- Whether the aircraft follow and cockpit views stay (default: keep, they are the flight tracker).
- Highway source (asks the owner before any download).
