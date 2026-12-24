# DroneAwareIL

**[Open the live map →](https://droneawareil.up.railway.app)**

An OSINT drone conditions map of Israel: GNSS interference, official and community no-fly zones, wind and weather, all in one click.

![The live map near Hadera: a high GNSS interference hex over official and community drone zones, with a No-go briefing](docs/media/readme-map.webp)

*Awareness only, not for flight decisions.*

## What it's for

**Checking a spot before flying.** Other drone maps show zones and weather. None show whether satellite positioning (GNSS) has been unreliable at that spot. This map puts that first, next to the zones and the wind, in one briefing.

**Showing the method honestly.** Aircraft broadcast how good their own position fix is (ADS-B NIC and NACp). When many aircraft over one area report a poor fix, that is an *interference indicator*. It does not show the cause: jamming, spoofing, old avionics and receiver faults look alike. The project tests this signal against documented events and says plainly where it falls short.

## Features

- **Click any spot** for one briefing in the side bar. **Search** for a town or city to brief it without finding it on the map.
- **Side bar, most important first:** the verdict with "Data as of", then the conditions row, then **Why** (problems worst first, the checks that passed folded into one line), the latest published advisory, what this does not tell you, the zones, all advisories, and how the verdict is decided. The longer parts are folded and open with a click. When you scroll down, the verdict stays pinned at the top.
- **Street map when you zoom in:** at about city size the plain map turns into a dark OpenStreetMap street map, so parks, paths and street names are readable. Zoomed out it stays a clean outline map so the zones read clearly.
- **24 hours of GNSS** in hexes, where the look tells how recent the interference is. The history is saved, so it survives a restart. On the hosted site the server also reads flights by itself, so the history fills with no browser open.

  | Look | Meaning |
  | --- | --- |
  | Solid purple | Interference indicators in the last 3 hours |
  | Thin purple stripes | Indicators earlier in the 24 hours, no aircraft since |
  | Purple outline | Indicators earlier, newer reports looked normal |
  | Shows data, no purple | Planes flew, nothing flagged |
  | Nothing | Not enough planes. Not the same as clear |

- **Clickable hexes and zones** that explain themselves: what it is, where it comes from, and for a hex when interference was last seen.
- **Layers panel docked at the left edge**, with the zone and GNSS keys beside it and **Replay a recorded day** in the same strip. Replays are clearly labelled as replays.
- **First-visit card:** new visitors get one short card with the zone colours, the GNSS hex looks and the verdict words, in English or Hebrew. It shows once.
- **? help** in the same strip: what the verdict words mean, the zone colours, the hex looks, and a link to how the GNSS warning was tested.
- **Drone zones** in one colour scheme: red for official areas from the Israeli AIP, orange for unofficial ones (community data or indicative airport buffers). Each official zone shows its AIP edition and "Consult NOTAM".
- **Wind and weather** from airport reports (METAR and TAF) and forecast winds, with forecasts labelled as forecasts.
- **English and Hebrew**, with the page right to left in Hebrew.
- **On a phone** the side bar is a bottom sheet: down shows only the verdict, a tap or a drag opens it half or full. The bottom bar has Layers, ? help and History (replays), and a one-tap English/Hebrew switch sits in the top corner.
- **Results page** with the validation numbers and their limits, opened from "How we tested the GNSS warning" in the ? help.
- **Never "clear" by accident:** missing data, a short history or a source that is down is said out loud, never shown as good conditions.

## Results in short

Measured on the map's current small hexes and last-3-hour rule (full numbers, the older rule's numbers and limits in [docs/VALIDATION.md](docs/VALIDATION.md)):

- 47% of hex-days (95% CI 43 to 51%) reached medium or high on two documented Tel Aviv FIR interference days.
- 52 of 14,170 hex-days (0.4%) reached medium or high in a central Europe control. The lowest violet tier fires there on one hex-day in five, so on its own it is not specific.
- 30% reached medium or high over Israel on 11 days with no documented event. That may be real ongoing interference or false alarms.

No single hex is validated, since no hex-level ground truth exists.

## What it does not show

No military aircraft (their anonymous reports still count toward GNSS), no military units, bases or movements. Military-linked restricted areas show only as restricted areas. Where the map has no zone data it says so; empty is never clear.

## Tech

JavaScript with Vue and Pinia, CesiumJS for the map, H3 hexes for GNSS, and a small Node server (Vite) that reads flights, works out the GNSS answer, keeps the 24-hour history and caches every outside source. Aircraft identifiers never leave the server.

## Data and credit

Flights from adsb.lol (live and history), zones from the Israeli AIP (used with the written permission of the Civil Aviation Authority of Israel; always check the [official AIP](https://www.gov.il/en/pages/electronic-aip) and NOTAM) and OpenAIP, weather from AviationWeather.gov, wind forecasts from [Open-Meteo.com](https://open-meteo.com), space weather (Kp index) from GFZ Potsdam (CC BY 4.0), map data from Natural Earth and [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL), with OpenStreetMap's own map tiles for the zoomed-in street map. Every source, with its terms and check date, is in [docs/sources.md](docs/sources.md); the original app's dataset terms are in [DATA_SOURCES.md](DATA_SOURCES.md).

Built on [God's Eye View](https://github.com/bilawalsidhu/gods-eye-view) by Bilawal Sidhu, under the MIT licence (see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)). God's Eye View™ is a trademark of Metaversity LLC. This project is not affiliated with or endorsed by it.
