# Reference lines: published ceasefire lines as a dated, sourced layer (DRAFT, needs owner approval)

Date: 2026-11-25. Status: draft, nothing built. Research done today is in `docs/sources.md` (entry dated 2026-11-25).

## What it is, in one paragraph
A thin, optional layer that draws published demarcation lines (for example the UN Blue Line between Lebanon and Israel) so the map answers "where is the line relative to this spot" without anyone guessing. It is Tier 2 in CLAUDE.md and has hard rules already: published ceasefire lines only, ONE named, dated, licensed source per line, stored as versioned GeoJSON with `source` and `as_of`, shown with a staleness label, and never traced from a news graphic.

## Research result (honest version)
I could not verify a licensed, downloadable dataset for any current line yet:
- **Blue Line (Lebanon and Israel, 2000) and UNDOF Area of Separation (Golan, 1974):** only map images found (UN Digital Library). No geodata with a licence. Drawing from an image would be tracing, which the hard rules forbid.
- **"UN approved map shapefiles" (ArcGIS Online, uploaded by a UNEP-live account):** says "no special restrictions" but names no source and no licence, and I could not see which layers it holds. Not an official UN Geospatial listing, so it fails "one named, dated, licensed source".
- **1949 armistice lines (Oxford, ACSS Dataverse, 2025, 7.5 KB shapefile):** a real dataset with citation requirements and custom terms I have not read (PDF). It is a historic line, not a current one.
- **Not checked yet:** UN Geospatial terms (geoportal.un.org), OCHA oPt datasets on HDX (licence to confirm), and an OpenStreetMap extract (ODbL, which fits the adsb.lol ODbL handling) if OSM carries the Blue Line with a dated source.

## Decision the owner has to make first (not a build question)
Which lines should exist at all? Each one is a statement the map makes:
1. **Blue Line (UN, 2000):** the line the UN uses for Lebanon and Israel. Civil, widely cited, relevant to south Lebanon drone awareness.
2. **UNDOF Area of Separation (1974):** the Golan separation area.
3. **1949 armistice (Green) line:** historic. It would sit inside the area the owner treats as one core coverage area (Israel, Gaza and the West Bank), so showing it is in tension with that framing. Default: NOT drawn unless the owner asks for it.
Default proposed: lines 1 and 2 only, and only once a licensed source is verified.

## How it would work once a source is verified
- One GeoJSON file per line in `src/data/referenceLines/`, each with `source` (name and URL), `licence`, `as_of` (publication date of the dataset), `accessed` and `verified`, plus the geometry exactly as published (simplified only to a documented tolerance).
- A pure function `referenceLineStatus(line, now)` returns the staleness label ("dataset from 2023, 2 years old; check the source"). A validity test fails if any field is missing, mirroring the advisory design.
- A small layer in the existing layer panel, off by default, legend row per line with its source and date, dashed thin grey-blue line (never red or orange, those are zone colours; never violet, that is interference).
- The briefing sidebar says "Near the Blue Line (about 3 km). Published line, source, date." for a clicked spot within a few kilometres, with the same awareness-only line.
- It never changes the Go/No-Go verdict by itself. The line is context, not a restriction.

## Honesty rules kept
- A line is a published demarcation, not a restriction and not a statement about who controls ground. The label says "published line" and names the source.
- If no verified source exists the layer is not shown at all (no placeholder line, no hand-drawn estimate).
- No military unit positions or movements. Only the line.

## Tests (written first, when a source exists)
Staleness labels, required fields in the real files, geometry validity (closed or open lines, inside the region box), legend and layer wiring, sidebar text for near and far spots, i18n catalog.

## Open questions for the owner (one at a time)
1. Which lines (default: Blue Line and UNDOF only)?
2. May I read the ACSS terms PDF and the UN Geospatial terms to look for a licensed source? (Read-only, no download of data until the terms are read.)

## Not in scope
Any line not published by a named body, border disputes, news-graphic tracing, weather or GNSS changes.
