> Research notes on where drone no-fly and restricted zone data can come from. Collected 2026-11-22 by a research subagent reading public pages (not a browser), then extended by the main session. Figures and terms are quoted, not hand-verified. Summary and verdicts are in `docs/sources.md`. Read the terms again before using any source.

# Drone-zone data sources: Israel and margin (read 2026-11-22)

Civil aviation data only. Nothing here lists or locates military installations. Where a source has a "military/restricted/danger" category, that is flagged for the owner below. Anything I could not open is marked "unverified" or "not found".

## Summary table

| Source | Coverage | Access | Format | Licence and terms | Freshness | Usable here |
|---|---|---|---|---|---|---|
| OpenAIP (openaip.net) | Worldwide airports, airspaces, navaids. Israel (IL) file NOT confirmed: the export page showed only 50 of 5,297 rows (AD, AE, AF visible). | Website export table, per country and type (signed S3 links, expire after 24 h), plus a Core API (api.core.openaip.net, API key, bbox query; key detail comes from third-party docs). | GeoJSON, NDGeoJSON, JSON, OpenAIR v1/v2, SeeYou CUP/CUPX, openaip v1 XML (listed on export page). | Page quote: "OpenAIP data is licensed under the Attribution-NonCommercial 4.0 International (CC BY-NC 4.0) license." Also: third parties "may ship it in paid apps as long as they don't exclusively sell the data". Attribution required, non-commercial only. API rate limits and key terms: unverified (docs page returned empty). Automated-access rule: unverified; the export page is a normal download path. A third party (AirTrail docs) calls it CC BY-NC-SA, which conflicts with openaip.net; trust openaip.net. | Crowd-sourced, continuous edits. Accuracy for Israel: unverified. Not an official AIP. | Yes for a private non-commercial project, with attribution. Check IL rows exist first. Confidence: lower (community data). |
| Israel AIP (gov.il electronic AIP, CAAI) | Official Israeli airspace: prohibited (LLP), restricted (LLR), danger (LLD), CTR, TMA per AIP ENR. | gov.il electronic AIP page (returned HTTP 403 to my fetcher, so contents unverified). Hebrew AIP PDFs exist on gov.il/BlobFolder (a search hit showed a section on prohibited areas, LLP). | PDF and HTML tables with coordinates. No GeoJSON or API found. | Copyright notice and reuse terms: not found (page blocked). Treat as all rights reserved until read. | AIRAC cycle (28 days). | Unclear. Authoritative, but you would have to hand-digitise from PDFs, and reuse terms are unverified. |
| DronesIL CAAI (official app, Ministry of Transport / CAAI) | Israel drone zones and airspace restrictions. | iOS app (v1.0.26, 27 Jan 2025) and an Android version likely. No public download or API found. A third-party guide says the map is updated weekly by "ICD" (secondary source, unverified). | In-app map only. | App Store: "The official maps application of the Civil Aviation Authority of Israel", "(c) 2024 Civil Aviation Authority Of Israel". Terms link points to a gov.il "maps terms of use" page I could not find or read. No redistribution licence found. Reviews say zones are outdated or inconsistent with other maps. | Unclear; user reviews say stale. | No for the data (no export, no licence). Fine to cite as the place users must check. Do not scrape the app or its tile backend. |
| OurAirports | Global airport points, runways, frequencies, incl. Israel, Jordan, Lebanon, Syria, Cyprus. | CSV files from ourairports.com/data (the cert was expired when I tried) and the GitHub mirror davidmegginson/ourairports-data. | CSV (airports, runways, navaids, countries, regions). | GitHub LICENSE file: "This is free and unencumbered software released into the public domain." (Unlicense). The data page itself states no licence. | Files regenerated daily. | Yes. Good for airport-radius zones. Radius is your own rule, not an official zone, so label it that way. |
| Natural Earth / OpenStreetMap | Borders, coast, parks, nature reserves (OSM tags `boundary=protected_area`, `leisure=nature_reserve`). | Not read in this session. | Shapefile/GeoJSON (NE), OSM extracts/Overpass. | Natural Earth public domain and OSM ODbL: from memory, NOT verified today. Check before use. | n/a | Unclear until the terms are read. Useful for the "nature reserve" layer (CAAI app guides say Nature and Parks Authority land is a restricted colour; secondary source). |
| Cyprus DCA (drones.gov.cy) | Cyprus geo-zones: Zone A red (prohibited, around Larnaca and Paphos airports), Zone B yellow (permission needed). | Official site offers a geo-zones JSON for upload to drone apps (secondary sources only; I did not reach drones.gov.cy). | JSON (DJI-style upload file, per secondary source). | Not read. Unverified. | Unknown. | Unclear. Worth one manual check. |
| Jordan, Lebanon, Syria, Egypt | Margin countries. | Nothing found. | none | not found | n/a | No. Show "no data" per project rule. |
| EUROCONTROL / EASA / ICAO | EASA CZIB bulletins on Israel and neighbouring airspace exist (advisory text, not polygons). EUROCONTROL PDFs are an overview. ICAO AIP data is not open. | PDF/web bulletins. | PDF | Not machine-readable zone data. Licence not read. | CZIB dated pages exist, e.g. 2024-02-r3, 2025-02-r2. | No for polygons. Useful as a text citation for "conflict zone advisory". |
| Other open drone-zone datasets (other countries) | Not Israel. Examples: Denmark GeoJSON, Ireland IAA GeoJSON, UK, Switzerland (opendata.swiss), France GitHub project. Mapbox drone-feedback (US only, 2014). | Various. | GeoJSON, shapefile | Mapbox repo described as CC-0 but US only and from 2014. | Varies | No for Israel. Only a format reference. |
| DJI GEO / FlySafe, Airmap/Aloft, DroneZones aggregators | Global commercial. | Not read. | Proprietary or API | Not read; commercial dataset terms usually forbid redistribution (assumption, unverified). | n/a | No. |

## Category flag for the owner
Official Israeli sources (AIP, the CAAI app) include restricted, danger and defence-related categories. Third-party guides describe the CAAI map as red for "border flight prohibition, security and facilities". I did not list or locate any. Decide whether to draw such areas at all. If you do, draw only as generic "restricted (per source)" polygons taken from a licensed civil source, never labelled by installation type.

## Recommendation
(a) Confirmed official restrictions: no legally clean machine-readable official source was found for Israel. Best path: cite the CAAI AIP (gov.il) and DronesIL app as authority, and ask the CAAI/ICD in writing whether airspace data can be used (this also satisfies your "check export access and terms first" rule). Until then, show "official data not available" rather than hand-traced zones.
(b) Lower-confidence areas: OpenAIP (CC BY-NC 4.0, fine for a private portfolio) for airspaces and airports if an IL file exists, plus OurAirports (public domain) for airport-radius circles. Label both "indicative, not official, awareness only". Cyprus: check drones.gov.cy manually.

## Open items
- Confirm IL rows in OpenAIP exports (filter by country code IL, 100 or 200 per page).
- Read OpenAIP API docs (docs.openaip.net returned empty) for key and rate limits.
- Get the gov.il AIP page and the maps terms-of-use text in a browser.
- Verify Natural Earth and OSM licence wording.

## URLs (all read 2026-11-22 unless noted)
- https://www.openaip.net (read, licence quote)
- https://openaip.net/data/exports (read)
- https://www.openaip.net/docs and https://www.openaip.net/legal (returned empty, unverified)
- https://www.openaip.net/data/terms (404)
- https://creativecommons.org/licenses/by-nc/4.0/ (linked, not read)
- https://www.gov.il/en/Departments/General/electronic-aip (403, unread)
- https://apps.apple.com/il/app/dronesil-caai/id6475662325 (read)
- https://davidmegginson.github.io/ourairports-data/ (read)
- https://github.com/davidmegginson/ourairports-data (read); raw LICENSE file (read)
- https://ourairports.com/data/ (cert expired, not read)
- https://www.geographyrealm.com/drone-zones-map-gis-data/ (read)
- https://www.easa.europa.eu/en/domains/air-operations/czibs/2025-02-r2 (search hit only)
- https://www.eurocontrol.int/archive_download/all/node/15935 (PDF, not parsed)
- Cyprus: https://dom.com.cy/en/live/blogs/flying-drones-in-cyprus-laws-and-restrictions/ (search hit only; secondary)

## Added by the main session: pages read directly on 2026-11-22
- **ICD no-fly page** (https://www.icd.org.il/noflyzones): three embedded Google My Maps (no-fly 2024, weekend flights, GPS interference via GPSJAM). Text says "All rights reserved to the Israeli Drone Organization. Do not copy this map", layers carry watermarks, last update 2025-12-19. Colour legend (translated from Hebrew): black = wartime emergency flight bans; green = Nature and Parks Authority per the AIP; red = border, security and facilities; blue = airports, landing pads, helicopter areas; orange = airspace limits and closures per the AIP (LLP, LLU, LLR, LLD); yellow = DJI closure. It says the official layers can be downloaded from the Civil Aviation Authority site and the Nature and Parks Authority site (links not found, terms unread), and that the AIP lists the areas as a map (Appendix A) and a coordinate table (Appendix B). It also lists plain rules of thumb (keep 2 km from airfields, 250 m from residential areas, no flying near power stations, prisons, army bases, fire zones, border areas; hobby height limit 50 m; keep line of sight). Those are the ICD's summary, not verified against the regulator.
- **Israel AIP page** (https://www.gov.il/he/pages/aip, updated 2026-11-10): PDF only. Terms: personal non-commercial information use only; copying, changing, distributing, displaying, publishing or storing the content needs prior written consent from the publisher "Mapa" (Mapping and Publishing Ltd). So the AIP coordinates cannot be hand-copied into this repo without consent. Contact for errors: aip@mot.gov.il.
- **DJI FlySafe** (https://fly-safe.dji.com/nfz/nfz-query): a human map viewer with a search box; zones appear at zoom. No export or API found. Terms forbid automated extraction. Viewed by hand only.

## Added 2026-11-23: official-layer search results
- **OpenAIP Core API** (https://docs.openaip.net, read 2026-11-23): key from an account (profile, API Clients), sent as header `x-openaip-api-key`; `GET /airspaces?country=IL&page=&limit=` (type filter: 1 restricted, 2 danger, 3 prohibited, 4 CTR, per the docs); rate limits exist but are not published ("cache responses"); licence CC BY-NC 4.0 with a required attribution link to openaip.net; contact webmaster@openaip.net. Israel coverage still unconfirmed until a key is used.
- **CAAI downloadable drone layer:** searched in English and Hebrew on 2026-11-23. No official download found. Result: still none.
- **Nature reserves and national parks (Planning Administration, https://www.gov.il/he/pages/nature_reserves_2, updated 2026-01-05):** the layer is an embedded Govmap view ("data source: Nature and Parks Authority"). No download link and no licence text on the page. The Authority offers a REQUEST FORM for geographic information (https://www.parks.org.il/files/הורדת-מידע-גאוגרפי/). Sending that form is an outward-facing request the owner has not approved. Terms of the Govmap layer itself unread.
- **Conclusion:** the only permitted machine-readable Israeli zone source found so far is OpenAIP (community, orange). Official red stays empty. DJI and the ICD map remain link-out only.
