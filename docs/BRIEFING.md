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
| Rain | rain now for the two large classes; showers near the station; rain or storms forecast within 6 hours (by the airport, or by the model for the spot: 0.1 mm in an hour or a 30% chance); a report that cannot tell | rain now for the other classes; thunderstorm, snow, hail or freezing rain now for every class |
| Cloud ceiling | within 1,000 ft of the planned altitude | within 500 ft |
| Flight category | MVFR | IFR or LIFR |
| Station and age | no station within 60 km, or report over 2 hours old | not applicable |
| Drone zones | inside any other official or unofficial zone; zone data unavailable or not covering the spot | inside an official AIP prohibited or restricted area |

- Under a zone **NO-GO** the card adds a smaller line: the verdict on GNSS, weather and forecast alone, not counting the zone. It is not permission to fly there.
- **Altitude:** the planned altitude is above ground. A zone is left out only when the plan is clearly below a floor also given above ground ("500 ft AGL"). Sea-level floors ("3,000 ft MSL", "FL400") are never compared, and a ceiling never clears a zone.
- **GO** only when every check has data and passes.
- **NO DATA** when both the GNSS feed and the weather have nothing to say.
- No data is never read as good: it lifts a verdict to CAUTION. Empty is not clear.

## Refreshing the published advisories
The list is `src/data/advisories/advisories.json` and is refreshed by hand (no script). Open EASA's [active list](https://www.easa.europa.eu/en/conflict-zone-status/active) (all pages) and [CZIB list](https://www.easa.europa.eu/en/domains/air-operations/czibs), the Syria bulletin page and the [Israeli CAA pamphlet page](https://www.gov.il/en/pages/global-navigation-satellite-system) in a browser. Copy only titles, dates and links, plus at most a one-line summary in our own words; never full text. Set `accessed` on each entry you checked and the file's `as_of` to today, and record any new or removed entry in `docs/sources.md`. Each entry shows its own "Last checked" date. The side bar no longer says the list may be out of date (owner, 2026-12-27); a weekly scheduled task rechecks the sources and reports to the owner instead.

## What it does not tell you
- GNSS findings are **interference indicators**. They do not show a cause (jamming, spoofing, a faulty transponder).
- Aircraft fly higher than a drone; the indicators describe the sky above, not the ground.
- The weather checks use **observations (METAR)**. METAR stations are few: in one sample hour only Ben Gurion reported inside Israel. A METAR with no wind value is shown as no data, never as calm air.
- **Rain** is read from the weather codes in the nearest airport report, so a local shower can be missed. The **Rain here** forecast covers the spot itself: Open-Meteo's model for its 0.1 degree cell (at most about 7 km away). It is text in the report only, never drawn on the map. The page says "none reported", never "dry". Only two makers in the research notes publish any rain resistance, so CAUTION for the large classes is a project choice, not a rating.
- The **Forecast** reasons (next 6 hours) are predictions, tagged FORECAST, and can be wrong. They come from the Open-Meteo model wind (height nearest the planned altitude among 10, 80, 120 and 180 m, plus 10 m gusts; CC BY 4.0) and from the TAF (instrument category, ceiling and rain) and the short trend at the end of a METAR. A forecast can raise a verdict to CAUTION but never to NO-GO. If a forecast is missing, too far away (over 60 km) or expired, the briefing says so and does not guess.
- **Coverage of the preset places** (model wind points, measured 2026-11-22): Tel Aviv 13 km, Haifa 5 km, Jerusalem 41 km, Tiberias 21 km, Nahariya 22 km and Eilat 1 km are inside the 60 km limit. **Be'er Sheva is 85 km from the nearest point, so it gets no wind forecast and no nearby weather station: the briefing says no data there and does not guess.**
- Checked on live data and with simulated NO-GO and NO DATA feeds (screenshots reviewed on desktop and phone widths). Validation of the indicators themselves is in `docs/VALIDATION.md`.

## Aircraft classes
Pick the aircraft on the page: **FPV**, **Small quad** (Mavic size), **Large multirotor**, **Small fixed-wing** or **Large UAV**. The class sets the wind and gust limits and how much high GNSS interference matters. The verdict card then shows a wind gauge and a gust gauge: a tick scale from 0 to 30 kt, an amber caution zone, a hatched red no-go zone, a solid marker for the observation and a dashed marker for the forecast. Every number is also printed as text, and a missing value is "no data", never zero.

| Class | Wind caution / no-go (kt) | Gust caution / no-go (kt) | High GNSS interference |
|---|---|---|---|
| FPV | 12 / 18 | 15 / 20 | CAUTION |
| Small quad | 14 / 20 | 17 / 23 | NO-GO |
| Large multirotor | 14 / 22 | 17 / 23 | NO-GO |
| Small fixed-wing | 15 / 22 | 18 / 24 | NO-GO |
| Large UAV | 14 / 21 | 17 / 24 | NO-GO |

These are **this project's illustrative numbers**, derived from published manufacturer wind ratings (see `docs/AIRCRAFT-LIMITS-RESEARCH.md`), not manufacturer or regulatory limits. A class is a rule set, not a model: it does not know your aircraft, payload or pilot. A 5-inch freestyle FPV quad has no manufacturer rating at all, so "FPV" means a consumer FPV model. VTOL fixed-wing aircraft have lower launch and landing limits than these cruise limits. Visibility, ceiling and weather-station rules are the same for every class. Temperature is not checked yet (published ranges are in the research notes).

## Interference indicator score (all Israel)

Two scores under the conditions row and in the map's GNSS panel: the last 3 hours
and the last 24. Each is the share of aircraft readings over Israel, Gaza and the
West Bank with low GPS accuracy, an aircraft counting once an hour, one degraded
reading discounted, graded on the hex scale (low up to 10%, medium 10 to 20%, high
over 20%). Under 20 readings there is no score. It is context for the whole area:
it fills no empty hex, describes no single spot and never changes the verdict.
Code: `src/layers/gnss/israelScore.js`, counted in `server/providers/gnssIntegrity.js`.
