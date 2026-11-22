# Aircraft class profiles for the Go/No-Go briefing: design (approved 2026-11-22)

Status: approved by the owner in chat on 2026-11-22 (profile design, limits table, Codespaces hosting, HUD look).

## Intent and why
Different aircraft tolerate different conditions. The briefing used one "small drone" rule set. A pilot, or a reviewer judging the project, should see the verdict for THEIR class of aircraft, with the margin to the limits shown, and with the GNSS interference indicator weighted by how much that class depends on GNSS.

## Goals
- An Aircraft selector with five classes: FPV, Small quad, Large multirotor, Small fixed-wing, Large UAV (civil only).
- Per-class wind and gust limits, and a per-class GNSS rule (FPV: high interference is CAUTION; the others: NO-GO).
- A wind-limits gauge (tick scale, zones, observation and forecast markers) shown with the verdict.
- A HUD look (dark ground, hairline cyan frames with corner brackets, tick scales, small readouts), using the Envato "HUD700 drone" preview as a style reference only. No assets copied, no military content or imagery.
- Existing behaviour unchanged when no class is given (the legacy "small drone" rules), so the existing briefing tests stay valid.

## Non-goals and anti-goals
- Not regulatory or manufacturer advice. Limits are this project's illustrative numbers, derived from published ratings, and the page says so.
- No per-model database, no temperature or rain checks yet (published ranges are recorded in docs/sources.md for later).
- Never colour alone for severity; "no data" never looks like clear; forecasts stay tagged FORECAST and capped at CAUTION; the awareness notice stays prominent.

## Constraints
- No new libraries, fonts or images. One static page. Light and dark themes both work. Phone width (560 px breakpoint) works.
- No em dashes in copy. Sentence case.

## Approaches considered
1. Class data profiles plus one engine, selector as chips, wind gauge (chosen): no per-class logic, shows margin.
2. A separate page per class: duplicates code. Rejected.
3. Free sliders for limits: no longer a published-limits story. Rejected.

## The limits (my inference from published ratings, see docs/sources.md; owner approved)
| Class | Wind caution / no-go (kt) | Gust caution / no-go (kt) | High GNSS interference |
|---|---|---|---|
| FPV | 12 / 18 | 15 / 20 | CAUTION |
| Small quad | 14 / 20 | 17 / 23 | NO-GO |
| Large multirotor | 14 / 22 | 17 / 23 | NO-GO |
| Small fixed-wing | 15 / 22 | 18 / 24 | NO-GO |
| Large UAV | 14 / 21 | 17 / 24 | NO-GO |

Medium interference stays CAUTION for every class. Visibility, ceiling and weather-station rules are unchanged.

## Left to the builder
Exact CSS, gauge geometry, and the wording of the short class note lines (plain English).
