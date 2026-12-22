# OSINT Drone Map (Israel region)

## What this is
Public portfolio project (repo public since 2026-12-21; the live site public since 2026-12-21 with `GEV_PUBLIC=1`), a defense-tech resume piece. A drone-focused OSINT map of Israel, Gaza, and a margin around the borders (south Lebanon, southern Syria, eastern Mediterranean). Cloned from bilawalsidhu/gods-eye-view (MIT). Keep LICENSE and attribution. Dataset terms live in DATA_SOURCES.md.
Core idea: GNSS interference analysis. Depth on ONE analytic layer beats many layers. Strip upstream layers that do not serve drone airspace awareness (CCTV, bikeshare, radio, etc.).

## Commands
- `npm ci` then `npm run doctor` (setup check)
- `npm run dev` (http://localhost:4173, no API keys needed to start)
- `npm test`, `npm run build`
- Node 24.22.1+ or 26.12.1+ (Node 25 is end-of-life). `npm run test:track` needs host Chromium.

## Where things live (upstream layout)
- `src/main.js` bootstrap and layer registration
- `src/data/` one module per layer (add ours here)
- `src/layers/`, `src/ui/`
- `docs/CURRENT-STATE.md` is the runtime reference. Read it before touching layers.
- Ours: `docs/superpowers/specs/` design docs, `docs/sources.md` source registry, `docs/STATUS.md` session handoff

## Scope
- Coverage: ONE bounding-box config constant, start near 29 to 35.5 N, 32 to 37.5 E.
- Tier 1: crewed aircraft (ADS-B, low-altitude filter), GNSS interference layer (NIC/NACp hex aggregation, then jamming vs spoofing, then source localization, plus a receiver-coverage layer), no-fly zones, weather (AviationWeather.gov METAR/TAF/PIREP/SIGMET, Open-Meteo wind at 10/80/120/180 m and gusts).
- Tier 2: Go/No-Go mission briefing (hero feature), reference-lines layer.
- Tier 3: space-weather baseline, historical replay (adsb.lol ODbL), natural-language agent via MCP.

## Hard rules (never violate)
- NO military unit positions, force movements, arrows, or real-time operation or strike locations. No scraping channels that report them.
  - Owner exception (decided 2026-11-22; on 2026-12-16 the owner kept it for a public repo and public site too): an official, published airspace restriction area may be drawn even where it covers a military-linked site (for example the Kirya), shown only as a "restricted area" with its source and date. Never unit names, unit positions, force movements, or operations. Colours (owner decision 2026-11-24): restricted or prohibited zones draw red, everything else orange. Since 2026-11-29 red means an official AIP Israel area (ENR 5.1); OpenAIP-only shapes are orange (unconfirmed), the owner no longer counts OpenAIP as official. Gaza is shown only by sourced zones: AIP area LLP19 (owner decision 2026-12-02; the hand-drawn "unverified" outline was removed).
  - Owner decision (2026-11-26): the hard line is NO military UNITS (no unit names, unit positions or force movements). Engagement or conflict lines may be drawn as plain lines, with no unit positions behind them. Real-time operation or strike locations stay out until the owner says otherwise.
- Reference lines (owner decision 2026-11-26): two kinds, always labelled apart. OFFICIAL = published ceasefire or separation lines. REPORTED = engagement or conflict lines from a named source. Each needs one named, dated, licensed source, stored as versioned GeoJSON with `source`, `as_of` and `kind` (official or reported) fields, shown with a staleness label. Never trace news graphics. Reported lines say "reported, not official" and never carry unit positions.
- Empty data is not "clear". Always show the coverage layer. Core coverage area (owner decision 2026-11-24): Israel, Gaza and the West Bank are treated as one area for zone data, not as a lower tier. Some zone data from the neighbouring sides (south Lebanon, southern Syria, northern Sinai) is wanted too. Wherever a zone comes only from a community source, the source line says so. Everywhere else in the region shows "no data" for no-fly zones.
- Label model forecasts as forecasts. Show: "Awareness only, not for flight decisions."
- The repo is public (owner decision, done 2026-12-21). Everything pushed to main is visible to anyone. Never commit `.env`, keys, or large datasets (big data lives in C:\dev\data, outside the repo).
- **Israeli AIP zones come with conditions (owner decision 2026-11-29, written permission from the Civil Aviation Authority of Israel).** Every official zone must show its AIP edition, that it is a snapshot, where the most up-to-date source is (https://www.gov.il/en/pages/electronic-aip) and "Consult NOTAM"; never remove that wording (tests guard it). Keep the edition current (`node tools/zones/fetch-aip-areas.mjs --check`). Never copy the AIP remarks free text (it names forces). **PUBLIC RELEASE NEEDS A NEW EMAIL TO THE CAA FIRST:** if the owner mentions going public, hosting openly, deploying, sharing a link, a public repo or a public portfolio page, raise `docs/PUBLIC-RELEASE-CHECKLIST.md` BEFORE planning anything else, and do not publish until the CAA has answered in writing.

## Data source rules
- Before using any source, verify availability, terms, and rate limits. Record in `docs/sources.md`: name, URL, terms, limit, date checked, verified yes/no. Flag anything unverified.
- Known limits to RE-VERIFY: OpenSky uses OAuth2 (basic auth retired March 2026); airplanes.live free tier about 1 request/s; Open-Meteo is free for non-commercial use with attribution and about 10,000 calls/day; AviationWeather.gov needs no key; ACLED needs registration and prohibits scraping.
- Cache server-side. Never call upstream providers per browser user.
- No-fly zone data (CAAI/ICD): check export access and terms first.

## Interference layer
- ADS-B reports accuracy, not cause. Never claim "jamming" as fact, say "interference indicators".
- Validate against known events. Report precision and recall. State limits in a one-page write-up.

## Workflow
- Superpowers order: brainstorming, short design doc approved by me, writing-plans, test-driven-development, verification-before-completion. Build nothing before I approve the design doc.
- Show command output as evidence before claiming anything works. Mark estimates as estimates.
- Ask me before changing anything through connectors or external services.
- Small commits, clear messages.
- Session start: read docs/STATUS.md. Session end: update it (done, next, open questions) and commit.
- If the ponytail skill is installed: use it for plumbing and UI. Switch it off ("normal mode") for the core analytic algorithms, where under-building is the risk.

## Communication
Big picture first, then technical detail. Short messages, one question at a time. Plain language. Be direct: stress-test ideas and tell me when something is weak. No em dashes.

## Agent skills

### Issue tracker

Issues live in GitHub Issues for this repo (via the `gh` CLI). See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: one `CONTEXT.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
