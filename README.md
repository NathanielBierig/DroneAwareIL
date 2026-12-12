# DroneAwareIL

### 🛰️ **Open the live map →** (link coming later, once the password-protected site is up)

No account, no install: it opens in the browser (the site has a password while it is private).

A drone conditions map of Israel: click any spot and see GNSS interference first, then drone zones, then wind and weather.

<!-- PICTURE: current screenshot of the map goes here (ticket 15, after tickets 10 and 14). -->

*Awareness only, not for flight decisions.*

## What it's for

**Checking a spot before flying.** Other drone maps show zones and weather. None show whether satellite positioning (GNSS) has been unreliable at that spot. This map puts that first, next to the zones and the wind, in one briefing.

**Showing the method honestly.** Aircraft broadcast how good their own position fix is (ADS-B NIC and NACp). When many aircraft over one area report a poor fix, that is an *interference indicator*. It does not show the cause: jamming, spoofing, old avionics and receiver faults look alike. The project tests this signal against documented events and says plainly where it falls short.

## Features

- **Click any spot** for one briefing: GNSS indicators at the top, then zones, then wind and weather.
- **Search** for a town or city to brief it without finding it on the map.
- **24 hours of GNSS** in hexes, where the look tells how recent the interference is (in progress; today the live layer keeps 2 hours):

  | Look | Meaning |
  | --- | --- |
  | Solid purple | Interference in the last 3 hours |
  | Striped purple | Interference earlier in the 24 hours, no planes since |
  | Faint purple outline | Interference earlier, newer reports looked fine |
  | Shows data, no purple | Planes flew, nothing flagged |
  | Nothing | Not enough planes. Not the same as clear |

- **Clickable hexes** that explain themselves and say when interference was last seen, with a key on the map (in progress).
- **Recorded event days** to replay, clearly labelled as replays, so the layer can be seen at work.
- **Drone zones** in one colour scheme: red for official areas from the Israeli AIP, orange for unofficial or unconfirmed ones. Every zone, when clicked, says what it is and where it comes from (in progress for some red zones).
- **Wind and weather** from airport reports (METAR and TAF) and forecast winds, with forecasts labelled as forecasts.
- **Results page** with the validation numbers and their limits (in progress; the numbers are below).
- **Never "clear" by accident:** missing data, a short history or a source that is down is said out loud, never shown as good conditions.

## Results in short

Measured on the older daily flagging rule (full numbers and limits in [docs/VALIDATION.md](docs/VALIDATION.md)):

- 74.2% of cell-days flagged on documented interference days over Israel.
- 1 of 2,368 cell-days flagged in a central Europe control.
- 53.3% flagged over Israel on days with no documented event. That may be real ongoing interference or false alarms.

The new 24-hour looks have **not** been validated yet. No single hex is validated, since no hex-level ground truth exists.

## What it does not show

No military aircraft (their anonymous reports still count toward GNSS), no military units, bases or movements. Military-linked restricted areas show only as restricted areas. Where the map has no zone data it says so; empty is never clear.

## Tech

JavaScript with Vue and Pinia, CesiumJS for the map, H3 hexes for GNSS, and a small Node server that collects flights, works out the GNSS answer and caches every outside source. Aircraft identifiers never leave the server.

## Development

Needs Node 24.14 or later on 24.x, or 26.x (not 25).

```
npm ci
npm run doctor   # setup check
npm run dev      # http://localhost:4173, no API keys needed
npm test         # known failures are listed in docs/KNOWN-TEST-FAILURES.md
```

Research and validation tools are in `tools/gnss-research/`; zone builders are in `tools/zones/`.

## Data and credit

Flights from adsb.lol (live and history), zones from the Israeli AIP (used with the written permission of the Civil Aviation Authority of Israel; always check the [official AIP](https://www.gov.il/en/pages/electronic-aip) and NOTAM) and OpenAIP, weather from AviationWeather.gov, wind forecasts from [Open-Meteo.com](https://open-meteo.com), space weather (Kp index) from GFZ Potsdam (CC BY 4.0), map data from Natural Earth and © OpenStreetMap contributors (ODbL). Every source, with its terms and check date, is in [docs/sources.md](docs/sources.md); the original app's dataset terms are in [DATA_SOURCES.md](DATA_SOURCES.md).

Built on [God's Eye View](https://github.com/bilawalsidhu/gods-eye-view) by Bilawal Sidhu, under the MIT licence (see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)). God's Eye View™ is a trademark of Metaversity LLC. This project is not affiliated with or endorsed by it.
