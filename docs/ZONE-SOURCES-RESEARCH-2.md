# Zone data research, round 2 (2026-11-25)

Question: where can we lawfully get airspace and no-fly zone data for (1) Israel, the West Bank and Gaza, then (2) south Lebanon, southern Syria and northern Sinai, now that OpenAIP returned 0 airspaces for PS, LB, SY and EG? Read-only research, official terms pages read where they exist. Nothing was scraped, emailed or submitted. Round 1 is `docs/ZONE-SOURCES-RESEARCH.md`; entries are also in `docs/sources.md`.

## Big picture

1. **There is no lawful, machine-readable, polygon-level zone dataset for PS, LB, SY or EG that we can load today.** I checked every route the brief named. The best we can load now are advisories and aerodrome points, not zones.
2. **West Bank and Gaza have no separate airspace publisher that I could find.** I found no Palestinian AIP (search "PCAA AIP" returned only the closed Gaza airport). To my knowledge their airspace sits inside the Tel Aviv FIR (LLLL), so the authoritative source is the Israeli AIP, whose copy terms forbid reuse without consent (recorded in round 1). I did not re-verify the FIR statement in this pass. The 78 OpenAIP Israel airspaces already include zones that touch the West Bank (see STATUS). So for the core area the honest position is: one Israel-wide dataset, community-sourced, with a source line saying so.
3. **The neighbours publish AIPs, but not as open data.** Syria is public but has no zones in it. Lebanon gives its AIP only on request. Egypt publishes amendments but no reuse terms.
4. **The one clean, citable, machine-readable feed is EASA's conflict-zone list (CSV and JSON).** It is FIR-level text, not polygons. It already backs the advisory lines. It also shows that one thing in the app needs a check (see "Flag" below).

## Ranked options

| # | Source | Covers | Machine access | Terms (read) | Gives us | Verdict |
|---|---|---|---|---|---|---|
| 1 | EASA CZIB list (easa.europa.eu/en/domains/air-operations/czibs) | Active: Lebanon (CZIB-2026-06-R3, to 31 Jan 2027), Syria (CZIB-2017-03R21, to 30 Apr 2027), Jordan, Iraq, Iran, Gulf. No active Israel or Egypt bulletin. | CSV, JSON and RSS links on the page. | "Reproduction is authorised, provided the source is acknowledged, save where otherwise stated." Page also carries a disclaimer: not necessarily complete or up to date. | Dated advisory text per FIR (area, validity, status). No polygons. | **Load now** as advisory lines for Lebanon and Syria (text, link, date, staleness). Never a zone shape. |
| 2 | OurAirports (already used) | PS 7 rows (5 closed, 2 heliports), IL 58, LB 39, SY 60, EG 144 (checked in our local CSV). | CSV | Public domain. | Points. In our box only civil scheduled fields are drawn already (El Arish, Taba, and so on). | **Already loaded.** Palestine has no live aerodrome here (Gaza airport PS-0006 is closed since 2001), so nothing to add for Gaza. |
| 3 | OSM airports via HDX (HOT exports, ODbL), Syria page read in full | Per-country aeroway extracts (Syria 1,786 features; I read only the Syria page, the Lebanon page appeared in search, PS, IL and EG pages not opened). | GeoJSON, GeoPackage, Parquet, KML, SHP, PMTiles download, no key. Updated monthly. | ODbL 1.0 (attribution, share-alike on derived databases). | Taxiways, helipads, runways, aprons. | **Not recommended.** The Syria file includes named military air bases and border-post helipads. Our hard rule is no military sites, and a clean filter is not possible without reading each feature. Fine as a private reference only. |
| 4 | OpenStreetMap itself | all | Overpass, extracts | ODbL. The OSM wiki says "Don't map airspace". | No airspace polygons exist in OSM. | **Dead end** for zones. |
| 5 | open flightmaps (OFM) | 19 European countries plus South Africa and Namibia. No Israel, Lebanon, Syria, Egypt or Palestine (checked both download pages). | n/a | General Users' Licence (royalty-free, commercial use allowed). | nothing here | **Dead end** (no coverage). |
| 6 | Syrian eAIP (eaip.gaca.gov.sy, GACA) | Syria. Current edition: initial AIP, effective 28 Oct 2026. | Public site and a full-AIP PDF link. | No copyright or reuse notice found in the preface (GEN 0.1). Reuse terms **unverified**. | ENR 5.1 says Prohibited NIL, Restricted NIL, Danger NIL, so there are no zones to take. A search hit from an older edition mentioned a blanket rule for areas over military installations. I could not find that wording in the current edition. | **No zones to load.** Cite as the official source of "no published areas" only if the owner wants a line. Do not repeat the military wording. |
| 7 | Lebanon AIP (olba.aero/AIP.php, Lebanon DGCA material) | Lebanon | Form: name, company, email, then the AIP is sent. | No terms shown. Access is on request. | Unknown, not opened. | **Needs owner permission.** Submitting the form is outward-facing and was not done. |
| 8 | Egypt AIP (NANSC, nansceg.net/ais.html; ECAA civilaviation.gov.eg) | Egypt, including Sinai (HECC) | Amendment PDFs are linked openly. Base AIP not seen. | No reuse terms found. Page is a 1990s-style site. | Unknown. Egyptian drone and restricted-area detail unverified. | **Needs owner permission** or a licence check before any reuse. |
| 9 | Israeli AIP, ICD map, DronesIL, DJI | Israel (and effectively the West Bank and Gaza) | PDF or app only | Round 1: copy forbidden or no licence. | n/a | **Do not scrape.** Ask the publisher (owner decision, not sent). |
| 10 | Safe Airspace (safeairspace.net, OPSGROUP) | FIR risk text for Lebanon, Israel, Syria, Egypt and others | Web pages. I saw no API or licence statement. | **Unverified** (no terms page read). | Useful dated context ("Lebanon: Level One, do not fly", Egypt "no longer an EASA CZIB"). | **Link only.** Do not copy text or levels without reading their terms. |
| 11 | Community FIR boundary files (VATSIM data, OSM forum thread, gists) | World FIR polygons | GitHub | Licence not read. VATSIM data is for simulation ("not for real aviation"). | Would let us draw Beirut and Damascus FIR lines. | **Hold.** Needs a clear licence and a labelled "not official" tag. Low value; text advisories are enough. |
| 12 | NOTAM feeds (FAA, ICAO-derived) | Tel Aviv, Beirut, Damascus, Cairo FIRs | FAA NOTAM API needs registration (not read) | Unverified | Temporary danger and closure areas. | **Do not use.** These areas follow live operations, which the hard rules exclude. |
| 13 | OCHA oPt "Access Restricted Areas" (HDX) | Gaza land and sea access areas | Download | Search snippet only. | Not airspace. Also an access regime tied to military rules. | **Not suitable** for this layer. |

## Recommended plan

**Load now, no permission needed**
1. **Lebanon and Syria advisory lines from the EASA JSON or CSV.** Dated, linked, staleness label, source acknowledged. Same pattern as the Israel, Lebanon and Jordan advisories that exist. Syria CZIB text (read from Safe Airspace summary only, not EASA's page) mentions western Syria; read the EASA bulletin itself before quoting any area.
2. Keep Lebanon, Syria and Sinai as grey "no data" for zones. Each grey area can carry a one-line source note: "EASA advises against operating in this FIR (date)". That is more useful than grey alone and stays honest.
3. Core area (Israel, West Bank, Gaza): keep the single OpenAIP-based dataset. Add a source line stating it is community data and that no separate West Bank or Gaza publisher exists.

**Needs the owner's permission (nothing sent)**
4. A request to the Israeli CAA and the AIP publisher (Mapa) for written reuse consent. This is the only route to official polygons for the West Bank and Gaza.
5. Lebanon: fill the AIP request form, and Egypt: ask NANSC or ECAA. Syria: ask GACA about reuse. Low odds for polygons, since Syria lists NIL.

**Not worth doing:** OSM or HDX airfield dumps (military mix), NOTAMs (live operations), OFM (no coverage).

## Flag for the main session

The EASA list shows every Israel bulletin as **Withdrawn** (2024-02 R3, 2023-03 R3, and the 2025-02 R2 Middle East one), and the North Sinai bulletin withdrawn (CZIB-2017-09R13, validity ended 31 Dec 2023). No Israel or Egypt bulletin is active on 2026-11-25. If the briefing's advisory block shows an "EASA Israel" line as current, check that its wording and staleness label say "withdrawn" or that the entry is removed. I did not touch app code.

## Limits of this pass

- I read EASA's copyright page and the CZIB list page; I did not open an individual CZIB or the JSON export file.
- HDX: only the Syria airports page was read in full. Lebanon appeared in search. PS, IL and EG HOT pages were not opened.
- The Tel Aviv FIR statement for the West Bank and Gaza is from general knowledge, not a source I read here.
- Safe Airspace, VATSIM data, FAA NOTAM and OCHA terms were not read.
- Lebanon and Egypt AIP contents were not opened (form-gated or no stable URL).

**CORRECTION (main session, 2026-11-25, live read of https://www.easa.europa.eu/en/conflict-zone-status/active):** the Israel entry there is an Information Note for FIR Tel Aviv (LLLL) dated 16 Nov 2026, status Active. Only the older Israel CZIBs are withdrawn. So the briefing line (id easa-israel-note-2026-11-16) is correct and stays. The North Sinai and Egypt statement above was not re-checked.
