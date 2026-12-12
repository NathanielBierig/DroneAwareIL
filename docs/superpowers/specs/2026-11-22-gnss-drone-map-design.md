# GNSS interference drone map: design (MVP)

Status: APPROVED in advance by the owner on 2026-11-22 ("I pre-approve the design doc if it matches the MVP scope, the ground-truth rules, the original-work list and ROADMAP.md. Build through the phases."). Go/no-go test: GO, see `2026-11-22-gnss-go-no-go-report.md`.
Plan of record: `docs/archive/ROADMAP.md` (phases, exit criteria, fallbacks, autonomy rules).

## Intent and why
A private defense-tech portfolio piece: a drone-focused OSINT map of Israel, Gaza and a margin (south Lebanon, southern Syria, eastern Mediterranean) whose depth is ONE analytic layer: GNSS interference indicators derived from ADS-B NIC/NACp. Upstream (`gods-eye-view`) already draws a live, unvalidated, GPSJam-style cell map. The original work is what upstream lacks: history, validation against documented events, independent checks, confounder control, a jamming vs spoofing distinction, and a Go/No-Go briefing built on the result.

Audience: defense-tech reviewers. A claim must survive questioning, so limits are stated as loudly as results.

## Goals
1. Historical GNSS-indicator pipeline: archive to hex-by-time store (outside the repo), reproducing the go/no-go result.
2. Validation harness with precision and recall: Day A (documented event outside Israel; lower-confidence adsb.lol event such as Incheon NOTAM RKRR Z1401/25 or Jammertest, chosen only if data coverage is confirmed; Denver 2022 is a stretch because it predates the free archive), Day B (Israel, 16 Oct 2023, OPSGROUP-reported spoofing), Day C (same-day negative control region, central Europe). One-page limits write-up.
3. Confounder control: satellite geometry (HDOP from GPS almanac) and a space-weather baseline.
4. Independent check: reported ADS-B position vs multilateration position. MLAT does not depend on the aircraft's GNSS. Unproven in the literature found; a negative result is an acceptable, reported outcome.
5. Jamming vs spoofing signatures ("Beirut type" drift toward a false position is the documented example).
6. Receiver-coverage layer so empty is never shown as clear.
7. Crewed aircraft layer (low-altitude filter, military filter) and thin weather (METAR/TAF, Open-Meteo wind, forecasts labeled).
8. Go/No-Go briefing (hero) built on GNSS reliability plus weather, always with: "Awareness only, not for flight decisions."

## Non-goals (this MVP)
Source localization, natural-language agent via MCP, historical replay UI, local ADS-B receivers, reference lines, no-fly zones (stretch; show "no data" outside Israel if added), real-time anything beyond what upstream already does.

## Anti-goals (failure even if it works)
- Showing or implying military unit positions, force movements, strike or operation locations.
- Saying "jamming" as fact. Say "interference indicators".
- Presenting empty data as "clear", or claiming per-hex validation. Allowed claim: "consistent with published FIR-level reports".
- Circular validation: GPSJam, Wingbits and other NACp maps use the same ADS-B data; agreement with them is not evidence.
- Spending the budget on upstream showpieces (voice, director camera, cockpit) or plumbing at the expense of phases 3 to 7.

## Constraints
- CLAUDE.md hard rules apply in full. Repo stays private; no `.env`, keys, or large data in git (data in `C:\dev\data`).
- Sources are verified and logged in `docs/sources.md` before use. Cache server-side; never call upstream per browser user.
- Coverage is one bounding-box constant, start 29 to 35.5 N, 32 to 37.5 E.
- Upstream layers are hidden by unregistering, not deleted, until the MVP works. Military flights, installations and awareness layers must be off before anything is shown; the crewed-aircraft layer filters military-flagged aircraft.

## Approaches considered
- **A. Live-only.** Cheapest; extends the existing live layer. Rejected: nothing to validate against, adds little beyond upstream, weak as a portfolio piece.
- **B. History-first validation pipeline (chosen).** Ingest archived days to a hex-by-time store, score against documented events and controls, then feed the map and briefing. Costs the most data work but is the only route to a defensible claim. The go/no-go showed the data supports it.
- **C. Record the live feed ourselves.** No big downloads, but cannot reach the documented 2023 events and takes days to accumulate. Kept only as a way to extend coverage later.

## Decisions as made (owner, 2026-11-22)
MVP scope (not full Tier 1 and 2). adsb.lol archive for Day A, not OpenSky/Denver. Ground truth: event and FIR level only. Run autonomously under the policy in `docs/archive/ROADMAP.md`; commits auto-push to origin.

## Calls I made (owner can overrule)
- MLAT-positioned points are excluded from the classifier in our pipeline: they report NIC 0 by default and added 30 false-positive control cells in the go/no-go (upstream includes them as a GPS-loss signal; revisit when the MLAT independent check lands).
- Aggregate on the gpsjam grid (H3 res 4) first for comparability, and add finer or hourly views for analysis.
- Raw and derived data live in `C:\dev\data`; only small result tables and scripts are committed (`tools/gnss-research/`).
- Skipped the separate builder-review step because the owner pre-approved and the roadmap plus go/no-go report cover the same ground.

## Left to the builder
Store format and schema for the hex-by-time store; thresholds and statistics for precision/recall (state the confidence intervals); the exact spoofing-drift detector; the almanac source for HDOP; briefing layout; how to hide upstream layers cleanly. Log each choice in `docs/DECISIONS.md`.

## Known weaknesses to state in the write-up
Single-day feasibility so far; near region-wide saturation over Israel limits spatial contrast; sparse NIC/NACp samples per cell; abnormal traffic after 7 Oct 2023; no hex-level ground truth exists.
