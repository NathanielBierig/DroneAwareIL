# Coverage extension: one core area plus neighbour zones (DRAFT, needs owner approval)

Date: 2026-11-25. Status: draft. Nothing is built until the owner approves.

## Why
Owner decision (2026-11-25, now in CLAUDE.md): Israel, Gaza and the West Bank are one core coverage area for zone data. Some zone data from south Lebanon, southern Syria and northern Sinai is wanted too. Today the code still treats Gaza and the West Bank as a lower "partial" tier and shows a dashed "unverified" Gaza outline, and everything outside Israel is grey "no data".

## What the user will see (big picture)
1. The core area has no special tiers. No "partial and community-only" banner for Gaza or the West Bank, no separate Gaza outline row in the legend. Zones there look like zones anywhere else.
2. A zone that comes only from a community source still says so on its card and in the sidebar (source line). That is about data quality and keeps "empty is not clear" honest.
3. Neighbour zones (south Lebanon, southern Syria, northern Sinai) are drawn the same way when we have a permitted source for them. Where we have none, the area stays grey "no data".

## Proposed build (small steps, test first)
- Step A, coverage model: replace the two tiers (full and partial) with one core area (Israel, Gaza, West Bank) plus a list of neighbour areas that have zone data. Files: `tools/zones/build-coverage.mjs`, `src/data/zones/zoneCoverage.js` (generated), `src/briefing/zoneInfo.js`. The grey wash is drawn only where there is neither core nor neighbour data.
- Step B, sidebar and card text: drop the "partial and community-only" note for the core area, keep the per-zone source line. Check the 13 locales for any string that goes away or changes (new strings need all 13 locales).
- Step C, Gaza outline: remove the owner-declared dashed "unverified" outline and legend row (`src/layers/droneAirspace/gaza.js`) once real zones cover the area, or keep it only if the owner wants it. OWNER CHOICE below.
- Step D, neighbour data: fetch OpenAIP airspaces for Lebanon (LB), Syria (SY) and Egypt (EG, Sinai part only, clipped to the region box), merge into `regional-zones.geojson` through the existing OpenAIP route (`tools/zones/fetch-openaip.mjs`, `openaipZones.mjs`). Do not blindly rerun `build-region-zones.mjs` (it would drop the 78 merged OpenAIP zones). Record the source in `docs/sources.md` (CC BY-NC 4.0, attribution, free key, date checked).

## Sources and limits (to verify before step D)
- OpenAIP: CC BY-NC 4.0, free key. Israel returned 78 airspaces and Palestine (PS) returned 0, so coverage of LB, SY and EG is UNVERIFIED and may be thin. Expect thin or empty results and plan for "no data" there.
- No scraping of DJI, the ICD map or the AIP. No military unit names, positions or operations. Official restriction areas covering military-linked sites stay allowed as a generic "restricted area" with source and date (owner exception, private repo only).
- A new OpenAIP key is needed for the fetch (the old one was revoked). The owner supplies it at a prompt; it is never saved or committed.

## Open questions for the owner (one at a time)
1. Gaza outline: keep the red dashed "unverified" outline, or remove it once zones cover Gaza?
2. Should neighbour zones use the same red and orange colours, or a visible different treatment (for example a lighter outline) because the data is thinner there?
3. Can I fetch with a fresh OpenAIP key now, or wait?

## Not in scope
Lebanon, Syria and Sinai weather or GNSS changes (the region box already covers them), new layers, publishing.
