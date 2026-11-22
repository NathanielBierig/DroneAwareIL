> Research notes on DJI geo-zone data and other free drone-zone datasets. Collected 2026-11-22 by a research subagent reading public pages. Verdict: DJI zone data is NOT usable (terms forbid automated extraction, no official API). Read the terms again before relying on anything here.

# Drone zone data for an Israel-region civil awareness map: research

Read date for all items: 2026-11-22. Civil aviation information only. Military-type zones: the category exists in several sources below (flagged), none were listed or located.

## Verdict table

| Source | Contains | Israel / neighbours | Access | Format | Terms (quoted) | Rate limit | Currency | Usable here? |
|---|---|---|---|---|---|---|---|---|
| DJI GEO zones (FlySafe map) | Restricted, altitude, authorization, warning, "regulatory restricted" zones (example given: prison) | Unverified. Page is an interactive map only; I could not confirm which countries it draws. ICD (Israel) page points to it as showing where DJI locks flight | Website map only. DJI developer site offers no geo-zone API that I found. | Map tiles in a page | Site terms 6.9: "Use any robot, spambot, spider, crawler, scraper or other automated means or interface not provided by us to access the Site or to extract data". 6.10: no "mirror, frame or utilize framing techniques". Sec 10: "Except as expressly authorized by DJI, you may not make use of the Materials." Developer TOU: "you agree not to sell, license, rent, modify, distribute, copy, reproduce, transmit, publicly display ... any DJI Content" | none published | Map is maintained (since 13 Jan 2025 DJI zones are advisory-only except altitude and regulatory-restricted zones, per UAV Coach, secondary source) | NO |
| DJI unofficial endpoint (www-api.dji.com/api/geo/areas), used by GitHub project ol-dji-geozones | Same zone data as JSON | Same as above | Undocumented endpoint. Project README: "Nowadays, DJI doesn't offer any API documentation, so future support and access to the data is uncertain", CORS blocked, "all browsers requests must be proxied" | JSON | Falls under the same site terms 6.9 (automated access not provided by DJI) and sec 10. No licence for third parties found | unknown | unknown | NO. Not recommended: likely against terms. |
| OpenAIP | Community aeronautical data: airports, airspaces (types include restricted, prohibited, danger; military-type areas can be in it, flagged), navaids | Worldwide in principle. Israel and neighbours coverage and quality: unverified | Official: free account, API key for REST JSON, plus anonymous bulk file download; tile (TMS/MVT) services | JSON, GeoJSON, NDJSON, OpenAIR | Licence CC BY-NC 4.0. "OpenAIP data can be downloaded and used by anybody for non commercial purposes". Must attribute. "must not be used for primary navigation or flight planning. Never rely on openAIP data! OpenAIP data contains errors." Adaptations must be shared under same or similar licence. | Tile services rate-limited (number not published); docs "strongly recommend hosting your own tile cache" | Community maintained, per-country freshness unverified | YES, with caveats. Private non-commercial fits CC BY-NC. Attribute, label as non-authoritative, check Israel coverage first. It is airspace, not a drone-zone product. |
| Israel ICD no-fly map (icd.org.il/noflyzones, Google My Maps embed) | Volunteer-edited Israeli no-fly, restricted, danger layers; says it follows published aeronautical info | Israel only. Includes security-type zones (flagged, not listed) | Website map only. No download or API found | Embedded map | Hebrew page: "All rights reserved to the Israel Drone Organization". "Do not copy the map because of watermarks on the layers". "Does not replace official aviation regulations ... use the official CAAI map". Last update on page 25/07/2024 | n/a | Stale (2024) | NO for ingestion. Link out only. |
| CAAI (Civil Aviation Authority of Israel) official zone list | Official prohibited, restricted, danger areas (AIP), per ICD page | Israel | Not verified: I found only a link via ICD to a PDF; terms and machine-readable access unverified | PDF (unverified) | unverified | unverified | unverified | UNCLEAR. This is the right authoritative source; needs a direct check and written terms (CLAUDE.md already flags this). |
| Aloft (Air Control, Airspace API, Tile Server) | FAA layers plus US "authoritative agencies" geo portal data | US focus. Israel not mentioned | Developer API by sign-up; terms at aloft.ai/terms (not read) | API / tiles | Page does not state licence, price or coverage. Unverified | unverified | unverified | NO (US only as described, terms unverified) |
| AirMap | Former global drone airspace API | n/a | apis.io (2026-07) says company appears defunct, portal gone | n/a | n/a | n/a | Dead | NO |
| Altitude Angel | Drone airspace API | Not verified | Not checked, search gave no result | n/a | unverified | unverified | unverified | UNCLEAR, not pursued |
| brandonhimpfen/nofly-datasets (GitHub) | DC no-fly GeoJSON loaders | US (Washington DC) only | Git repo | GeoJSON | Code MIT; data "follows the original source", DC set listed CC Attribution | n/a | Updated Oct 2026 | NO (wrong region) |
| ol-dji-geozones, DroneNoFlyZoneMap (markzhong88, MIT), dronemapy | Viewer code (OpenLayers, Chrome extension for European zones) | Not Israel | Git repos | code | MIT is for code, not for any zone data it pulls | n/a | n/a | NO as data. Code ideas only. |
| EU UAS geographical zones (per-country, EASA framework) | Official national geo-zones | Not Israel. Cyprus, Greece only if needed as margin: unverified | Per-country portals | varies | varies per country, unverified | varies | varies | UNCLEAR, per-country check needed |
| ArduPilot / PX4 | Flight controller geofence code | No bundled public zone dataset found in my searches | n/a | n/a | n/a | n/a | n/a | NO (nothing to use; not exhaustively verified) |

## Direct answers on DJI

- Official documented way to get geo-zone data: none found. It is website and app only. The DJI developer pages I read offer SDK and cloud APIs, not a geo-zone data feed.
- Third-party map use: not permitted by anything I found. DJI's terms reserve all Materials, forbid automated extraction "not provided by us", and forbid framing or mirroring. No licence is offered for redistribution or caching.
- Unofficial endpoints exist (used by open-source viewers) but are undocumented, may break, and probably breach the terms. Not recommended.
- Note: DJI zones are a manufacturer's flight-controller rules, not law. Even if allowed they would be a weak truth source.

## Recommendation

- Authoritative layer: get Israel zones from CAAI/AIP (official). Do the terms and format check first. Until then show "no data" per CLAUDE.md rules.
- Lower-confidence fallback: OpenAIP, loaded from its bulk download (not scraped), cached server-side, attributed, labelled "community data, not authoritative, awareness only". Check Israel, Lebanon, Jordan, Egypt, Syria coverage in the file before relying on it. Keep the repo private and non-commercial so CC BY-NC holds; any derived file you share must stay CC BY-NC.
- Avoid: DJI map and its unofficial API, ICD map (copying discouraged, 2024), Aloft (US), AirMap (dead).
- For countries with no data, show "no data", not "clear".

## Not verified (say so in sources.md)

- Which countries DJI GEO actually covers around Israel.
- OpenAIP's Israel and neighbour coverage, update dates, and numeric API rate limits.
- CAAI export terms and machine-readable access.
- Aloft and Altitude Angel terms and coverage.
- ArduPilot/PX4 having no zone datasets (only searched generically).

## URLs read (all 2026-11-22)

- https://fly-safe.dji.com/nfz/nfz-query
- https://www.dji.com/mobile/terms
- https://developer.dji.com/policies/terms
- https://github.com/GastonZalba/ol-dji-geozones
- https://uavcoach.com/dji-flysafe/
- https://www.openaip.net/ , /docs , /legal
- https://www.icd.org.il/noflyzones , https://www.icd.org.il/english
- https://www.aloft.ai/developer/
- https://apis.io/providers/airmap/ (search excerpt only)
- https://github.com/brandonhimpfen/nofly-datasets
- https://github.com/markzhong88/DroneNoFlyZoneMap (search excerpt only)
- https://github.com/bilawalsidhu/gods-eye-view/issues/1006 (upstream added a US FAA-only restricted airspace layer)
- https://www.easa.europa.eu/en/light/topics/geo-zones-know-where-fly-your-drone (excerpt only)
