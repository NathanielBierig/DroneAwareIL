# DroneAwareIL

No account, no install: it opens in the browser. While the project is private, the hosted site asks for a password and there is no public link.

A drone conditions map of Israel: click any spot and see GNSS interference first, then drone zones, then wind and weather.

<!-- PICTURE: current screenshot of the map goes here. Waits for ticket 21 (English and Hebrew only), so the picture shows the final side bar. -->

*Awareness only, not for flight decisions.*

## What it's for

**Checking a spot before flying.** Other drone maps show zones and weather. None show whether satellite positioning (GNSS) has been unreliable at that spot. This map puts that first, next to the zones and the wind, in one briefing.

**Showing the method honestly.** Aircraft broadcast how good their own position fix is (ADS-B NIC and NACp). When many aircraft over one area report a poor fix, that is an *interference indicator*. It does not show the cause: jamming, spoofing, old avionics and receiver faults look alike. The project tests this signal against documented events and says plainly where it falls short.

## Features

- **Click any spot** for one briefing in the side bar. **Search** for a town or city to brief it without finding it on the map.
- **Side bar, most important first:** the verdict with "Data as of", then the conditions row, then **Why** (problems worst first, the checks that passed folded into one line), the latest published advisory, what this does not tell you, the zones, all advisories, and how the verdict is decided. The longer parts are folded and open with a click. When you scroll down, the verdict stays pinned at the top.
- **24 hours of GNSS** in hexes, where the look tells how recent the interference is. The history is saved, so it survives a restart. On the hosted site the server also reads flights by itself, so the history fills with no browser open.

  | Look | Meaning |
  | --- | --- |
  | Solid purple | Interference indicators in the last 3 hours |
  | Striped purple | Indicators earlier in the 24 hours, no aircraft since |
  | Purple outline | Indicators earlier, newer reports looked normal |
  | Shows data, no purple | Planes flew, nothing flagged |
  | Nothing | Not enough planes. Not the same as clear |

- **Clickable hexes and zones** that explain themselves: what it is, where it comes from, and for a hex when interference was last seen.
- **Layers panel docked at the left edge**, with the zone and GNSS keys beside it and **Replay a recorded day** in the same strip. Replays are clearly labelled as replays.
- **? help** in the same strip: what the verdict words mean, the zone colours, the hex looks, and a link to how the GNSS warning was tested.
- **Drone zones** in one colour scheme: red for official areas from the Israeli AIP, orange for unofficial or unconfirmed ones. Each official zone shows its AIP edition and "Consult NOTAM".
- **Wind and weather** from airport reports (METAR and TAF) and forecast winds, with forecasts labelled as forecasts.
- **English and Hebrew**, with the page right to left in Hebrew. Hebrew is being finished.
- **On a phone** the side bar is a bottom sheet: down shows only the verdict, a tap or a drag opens it half or full.
- **Results page** with the validation numbers and their limits, opened from "How we tested the GNSS warning" in the ? help.
- **Never "clear" by accident:** missing data, a short history or a source that is down is said out loud, never shown as good conditions.

## Results in short

Measured on the older daily flagging rule (full numbers and limits in [docs/VALIDATION.md](docs/VALIDATION.md)):

- 74.2% of cell-days flagged on documented interference days over Israel.
- 1 of 2,368 cell-days flagged in a central Europe control.
- 53.3% flagged over Israel on days with no documented event. That may be real ongoing interference or false alarms.

The 24-hour looks have **not** been validated yet. No single hex is validated, since no hex-level ground truth exists.

## What it does not show

No military aircraft (their anonymous reports still count toward GNSS), no military units, bases or movements. Military-linked restricted areas show only as restricted areas. Where the map has no zone data it says so; empty is never clear.

## Tech

JavaScript with Vue and Pinia, CesiumJS for the map, H3 hexes for GNSS, and a small Node server (Vite) that reads flights, works out the GNSS answer, keeps the 24-hour history and caches every outside source. Aircraft identifiers never leave the server.

## Development

Needs Node 24.14 or later on 24.x, or 26.x (not 25).

```
npm ci
npm run doctor   # setup check
npm run dev      # http://localhost:4173, no API keys needed
```

To use another port, set `PORT` first (PowerShell: `$env:PORT=4190; npm run dev`). `npm test` runs every test; the failures already known are listed in [docs/KNOWN-TEST-FAILURES.md](docs/KNOWN-TEST-FAILURES.md).

Research and validation tools are in `tools/gnss-research/`; zone builders are in `tools/zones/`.

## Deployment

The hosted copy is set up for Railway, built from the `Dockerfile` and run in hosted mode: every page and data request asks for a password, and the server refuses to start without one. How to switch it on and off, and which settings to set on the host, is in [docs/HOSTED-PASSWORD.md](docs/HOSTED-PASSWORD.md). Nothing goes public before the steps in [docs/PUBLIC-RELEASE-CHECKLIST.md](docs/PUBLIC-RELEASE-CHECKLIST.md) are done.

## Data and credit

Flights from adsb.lol (live and history), zones from the Israeli AIP (used with the written permission of the Civil Aviation Authority of Israel; always check the [official AIP](https://www.gov.il/en/pages/electronic-aip) and NOTAM) and OpenAIP, weather from AviationWeather.gov, wind forecasts from [Open-Meteo.com](https://open-meteo.com), space weather (Kp index) from GFZ Potsdam (CC BY 4.0), map data from Natural Earth and © OpenStreetMap contributors (ODbL). Every source, with its terms and check date, is in [docs/sources.md](docs/sources.md); the original app's dataset terms are in [DATA_SOURCES.md](DATA_SOURCES.md).

Built on [God's Eye View](https://github.com/bilawalsidhu/gods-eye-view) by Bilawal Sidhu, under the MIT licence (see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)). God's Eye View™ is a trademark of Metaversity LLC. This project is not affiliated with or endorsed by it.
