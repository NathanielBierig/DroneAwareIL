# Public release checklist (DroneAwareIL)

**Trigger:** any plan to make the repo public, host the map where outsiders can open it, deploy it, share a link, show it in a portfolio page or demo to people outside the owner's circle. When the owner says anything like that, Claude raises this file FIRST, before planning the work.

**Rule:** nothing goes public until item 1 is answered in writing. The rest are checked and recorded before the same date.

## 1. Email the Civil Aviation Authority of Israel again (THE BIG ONE)

- **Why:** on 2026-11-29 the CAA (head of AIS/AIM) allowed free use of the published AIP zones, with the condition to say where the latest official source is, and answered the public-release question with "contact us again when that becomes relevant". The record is in `docs/DECISIONS.md` (two entries of 2026-11-29) and `docs/sources.md`.
- **Do:** send a new email (Hebrew, short; start from `docs/EMAIL-HEBREW-AIRSPACE-DATA-CONSENT.md`) that says what goes public (the map, how zones are drawn, the wording shown with each official zone, where it is hosted), asks whether the use is still fine and under what wording, and asks about the MAPA GISrael notice below. Keep their reply in the repo notes (summary, no phone numbers or personal email).
- **Check before sending:** the official zones still show the edition, "snapshot of that one edition", the gov.il AIP link and "Consult NOTAM" (guard: `src/data/zones/aipZones.test.mjs`); the zones are the latest AIRAC edition (`node tools/zones/fetch-aip-areas.mjs --check`).
- **Record:** date sent, date answered, the answer, in `docs/DECISIONS.md`.

## 2. MAPA GISrael (open since 2026-11-29)

Owner decision 2026-12-02: do this later, but it must not be forgotten. Private, access-controlled hosting may be set up first; anything outsiders can open still waits for items 1 and 2.
The eAIP footer and the gov.il AIP page say copying or storing needs MAPA's prior written consent. Mapa never answered the owner's first email. Decide with the CAA's answer whether to write to Mapa again. Record the outcome.

## 3. Open data licences

- **OpenStreetMap (ODbL):** `src/data/basemap/osmDetail.json` and the search list are derived databases. Public use means the share-alike duty applies and the credit "© OpenStreetMap contributors" must stay linked to openstreetmap.org/copyright. Decide how the derived data is offered under ODbL.
- **OpenAIP (CC BY-NC 4.0):** non-commercial only, attribution required. Confirm a public portfolio page still counts as non-commercial, or drop OpenAIP-only shapes and neighbour zones.
- **adsb.lol (ODbL, and a CC0 file in the same history repos):** replay packs and the live feed. The licence conflict is recorded in `docs/sources.md`; settle it before publishing derived replay data.
- **Natural Earth:** public domain, no duty (the credit is shown anyway).

## 4. Hard rules and owner exceptions that depend on the repo being private

- `CLAUDE.md`: official restricted areas may be drawn even over military-linked sites ONLY while the repo is private. Revisit before release (names are already dropped; only ids and limits are shown).
- Gaza: decided 2026-12-02, shown by AIP area LLP19 only (it covers about 93% of the Natural Earth outline of the Strip; the rest is likely a boundary-drawing difference, not checked).
- No military unit names, positions, force movements or real-time operation or strike locations: re-run the scans in `docs/LEFTOVERS-SCAN-2026-11-26.md`. The bundled military-name pack and the two military MCP tools were removed (ticket 5), but the 3.8 MB pack is still in git history (a public repo needs a history rewrite). Ticket 26 (2026-12-13) removed the installations layer and every live military-name lookup (Overpass proxy, OpenFreeMap military tiles, Google Places search, the `military` place-search preset); the shared Overpass proxy now refuses any military query, and `src/noMilitaryLookup.test.mjs` guards it.

## 5. Safety wording

"Awareness only, not for flight decisions" visible on the first screen and in every briefing; forecasts labelled; empty data never shown as clear.

## 6. Security and hosting

- Secrets: `.env` and keys never committed; the OpenAIP key appeared in earlier transcripts, so rotate it; scan git history before the repo goes public.
- Hosting: upstream calls are cached server-side, never per visitor; an always-on server needs a standalone server entry, a login or access control, and rate limits.
- Open hosted site (issue 60, built 2026-12-21): `GEV_PUBLIC=1` runs the hosted site with no password. Before adding it: items 2 and 6 here are settled, a Railway hard spending limit is set (about $0.0005 and 10 MB per first visit, about 1 MB per reload), and the address check in `docs/HOSTED-PASSWORD.md` passes while the password is still on (a forged `X-Forwarded-For` must not escape the per-visitor limit of 300 data requests a minute). Key setup is unreachable in public mode (hosted server has no Provider Settings, and no address is trusted for it).
- Upstream licence: keep the MIT LICENSE and attribution of bilawalsidhu/gods-eye-view.

## Log

| Item                       | Done on    | By                | Note                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------- | ---------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 CAA email sent           | 2026-12-11 | owner             | Asked if anything else is needed before a free, non-commercial public site that points to the CAA site for current data. Mapa not mentioned yet: ask in the reply if they do not raise it.                                                                                                                                                                                                                    |
| 1 CAA answered             | 2026-12-16 | owner             | In writing: use of the AIP data is free; show that the most up-to-date data is on the AIP site, and keep following its updates (flight safety). Recorded in `docs/DECISIONS.md`. Done in issue 52: newer-edition notice on official zones; issue 54: daily workflow that updates the AIP zones by itself (`docs/sources.md`). MAPA GISrael not mentioned: the owner is asking in a reply (item 2 stays open). |
| 2 Mapa decided             |            |                   |                                                                                                                                                                                                                                                                                                                                                                                                               |
| 3 licences settled         | 2026-12-16 | owner             | Linked credits, ODbL downloads on the site, stance in `docs/sources.md` "Public site". Owner confirmed: publish the downloads; keep the site free of ads, donations and paid tiers (OpenAIP CC BY-NC).                                                                                                                                                                                                        |
| 4 hard-rule review         | 2026-12-16 | owner             | Ticket 26 (2026-12-13): live military-name lookups removed. Owner decided 2026-12-16: the repo may go public, and the official-restricted-area exception (e.g. the Kirya, ids and limits only) stays for public use. Still open: apply the history rewrite for the old names pack, scans in LEFTOVERS-SCAN.                                                                                                   |
| 6 open site ready          | 2026-12-21 | Claude (issue 60) | Public switch, caching, per-visitor limit, key setup locked; tests in `server/standalone/public-mode.test.mjs`. Switched on 2026-12-21 (repo and site public). Address check done the same day: Railway needs 2 trusted hops, now the default; limit verified live (`docs/HOSTED-PASSWORD.md`).                                                                                                               |
| 6 secrets and history scan |            |                   |                                                                                                                                                                                                                                                                                                                                                                                                               |
