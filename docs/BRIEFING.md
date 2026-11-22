# Go/No-Go briefing

Open `/briefing.html` (dev: `npm run dev`, then http://localhost:4173/briefing.html). Pick a place and a planned altitude; the page fetches two cached feeds and gives one verdict with its reasons.

**Awareness only, not for flight decisions.** The thresholds below are this project's own illustrative limits for a small drone, not regulatory limits.

## Inputs
- **GNSS interference indicators:** aircraft-reported navigation accuracy (NIC and NACp) from adsb.lol through `/api/gnss-integrity`, over the location's H3 cell and its neighbours. The score is the gpsjam formula `100 * max(0, bad - 1) / total`.
- **Weather:** the nearest METAR from `/api/aviation-weather/metar` (AviationWeather.gov), civil stations only.

## How the verdict is decided
The verdict is the worst of the checks. Code: `src/briefing/engine.js` (pure, tested); the rules are exported as `BRIEFING_RULES` and listed on the page.

| Check | CAUTION | NO-GO |
|---|---|---|
| GNSS indicators | medium (2 to 10%) or fewer than 5 aircraft | high (over 10%) |
| Wind | sustained 12 kt or gusts 15 kt | sustained 20 kt or gusts 22 kt |
| Visibility | under 5 statute miles | under 3 statute miles |
| Cloud ceiling | within 1,000 ft of the planned altitude | within 500 ft |
| Flight category | MVFR | IFR or LIFR |
| Station and age | no station within 60 km, or report over 2 hours old | not applicable |

- **GO** only when every check has data and passes.
- **NO DATA** when both the GNSS feed and the weather have nothing to say.
- No data is never read as good: it lifts a verdict to CAUTION. Empty is not clear.

## What it does not tell you
- GNSS findings are **interference indicators**. They do not show a cause (jamming, spoofing, a faulty transponder).
- Aircraft fly higher than a drone; the indicators describe the sky above, not the ground.
- The weather checks use **observations (METAR)**. METAR stations are few: in one sample hour only Ben Gurion reported inside Israel. A METAR with no wind value is shown as no data, never as calm air.
- The **Forecast** reasons (next 6 hours) are predictions, tagged FORECAST, and can be wrong. They come from the Open-Meteo model wind (height nearest the planned altitude among 10, 80, 120 and 180 m, plus 10 m gusts; CC BY 4.0) and from the TAF (instrument category and ceiling). A forecast can raise a verdict to CAUTION but never to NO-GO. If a forecast is missing, too far away (over 60 km) or expired, the briefing says so and does not guess.
- **Coverage of the preset places** (model wind points, measured 2026-11-22): Tel Aviv 13 km, Haifa 5 km, Jerusalem 41 km, Tiberias 21 km, Nahariya 22 km and Eilat 1 km are inside the 60 km limit. **Be'er Sheva is 85 km from the nearest point, so it gets no wind forecast and no nearby weather station: the briefing says no data there and does not guess.**
- Checked on live data and with simulated NO-GO and NO DATA feeds (screenshots reviewed on desktop and phone widths). Validation of the indicators themselves is in `docs/VALIDATION.md`.
