# Ground receiver check for the GNSS layer

Status: SHELVED by the owner on 2026-12-25. Nothing was built.

Why: only three stations in Israel were found with free data (Haifa, Mitzpe
Ramon, Metzoki Dragot). They could not fairly change the hexagons, so the map
would gain three dots with day-old readings. The national survey agency's
network is larger (19 stations in 2009), but its sign-up is aimed at companies
and needs billing details: https://www.gov.il/he/service/rinex-store-sign-up
Reopen only if access to that network, with the right to publish results,
becomes available.

Awareness only, not for flight decisions.

## In one paragraph

The map infers interference from what aircraft say about their own position.
Nothing independent checks it. A few fixed GPS receivers in Israel publish,
for free, how strong each satellite sounded every 30 seconds. We compare the
two on the same days. If the receiver method proves steady at quiet European
stations, we also show the Israeli receivers on the map as dated markers.

## How a ground receiver works

- It is an antenna bolted to something solid, listening to GPS satellites. It
  transmits nothing. It is not radar, and not a "satellite ground station",
  which talks to a satellite to control it or fetch data.
- For every satellite it logs C/N0: signal strength against background noise,
  in dB-Hz. A satellite high in the sky is normally strong, one near the
  horizon weaker, so "normal" depends on the satellite's height.
- One satellite dropping is usually a building, a tree or the satellite. Most
  satellites dropping together points to something at the receiver: extra radio
  noise, or a fault, or bad weather on the antenna. So it is an indicator, not
  a cause.
- Spoofing can leave C/N0 normal or even raise it. A normal reading therefore
  does not rule out spoofing.

## What exists (checked 2026-12-25)

| Station | Place | Role | Files |
|---|---|---|---|
| BSHM | Haifa | test, map | BKG, but not for 16 and 25 Oct 2023; the SOPAC archive has both |
| RAMO | Mitzpe Ramon | test, map | BKG; none found for 25 Oct 2023 |
| DRAG | Metzoki Dragot | test, map | BKG; none found for 25 Oct 2023 |
| NICO | Nicosia, Cyprus | test only, outside our map area | BKG, both event days |
| ZIMM | Zimmerwald, Switzerland | control | BKG, both event days |
| WTZR | Wettzell, Germany | control | BKG, both event days |

Both controls lie inside the existing European control region. So 25 Oct 2023
has one Israeli station, and 16 Oct 2023 has three.

Terms: the IGS (International GNSS Service) terms of 5 August 2020 offer the
data openly to scientific, educational and commercial users, and ask for
citation of IGS and the contributing organisations. They say it must not be
used for life-critical functions. SOPAC's own terms are not checked yet.

## Stage 1: the check (research only, no change to the app)

1. **Days.** The 13 days of `docs/VALIDATION.md`: 11 ordinary days in
   September 2023, and 16 and 25 October 2023.
2. **Normal level.** Per station and signal (GPS L1), the median C/N0 for each
   band of satellite height, from at least 20 days before the test days with
   the same receiver and antenna. The test days are never in it. An Israeli
   baseline may itself hold interference; that hides chronic trouble, and the
   report must say so.
3. **Drop.** At each 30 s step, take the median gap from normal over all
   satellites above 15 degrees. At least 5 satellites are needed.
4. **Station-hour states.** "Indicator": a gap at or beyond the limit, or the
   loss of at least half the expected satellites while the file continues, for
   5 minutes or more. "No indicator". "No data": under 30 minutes of data, or
   no file. No data is never counted as no indicator.
5. **The limit** is set on the baseline days of the two controls only, as the
   smallest gap that flags at most 1% of their hours. It is committed before
   any Israeli test day is opened.
6. **Comparison.** Per station-hour, the map's level in the hexes within 40 km
   of the station, using the validation harness as it is. Report all four
   combinations, with intervals resampled by whole day.

### Decision rules, fixed now

- **Method holds:** on the 13 test days, at most 1% of control station-hours
  are flagged. If not, stop: write up the failure, build no markers.
- **Agreement** is reported whatever it is, including none. With two event days
  it is evidence, not proof. No precision or recall is claimed from it.
- **Disagreement does not make the map wrong.** Aircraft at 10 km see sources
  up to about 410 km away over flat ground; a receiver near the ground sees far
  less. Only "both flagged" is strong evidence.
- No limit is changed after the test days are opened. Any later idea is
  labelled exploratory.

## Stage 2: markers (only if the method holds)

- Three small markers: Haifa, Mitzpe Ramon, Metzoki Dragot, in the GNSS part of
  the Layers panel, off by default.
- A click says: the station, the date the reading is for, one of "interference
  indicators at this receiver", "no indicators at this receiver, not a
  clearance" or "no data", the source, and that it measures one antenna.
- No circle or shading around a marker: it would claim coverage we cannot show.
- It never changes a hex colour or the briefing verdict.
- The server fetches each station file at most a few times a day and stores
  only the hourly result. Browsers never call the archive.
- English and Hebrew. Hebrew wording needs the owner's approval.

## Not doing

Satellites (too coarse here), locating a source, naming a cause, live streams,
adding stations from networks whose terms are not checked.

## Risks

- **Few events.** Two days, one with a single Israeli station. The likeliest
  honest result is "suggestive".
- **Receivers differ.** Each station is compared only with itself.
- **Archives stop.** A missing file shows "no data".
- **Aircraft data.** The local store is on the owner's PC. In the cloud the 13
  days must be downloaded again from adsb.lol, about 1.8 GB a day, one day at a
  time, deleted after use.

## Effort (estimates of agent working time)

Stage 1: 1 to 3 hours including the downloads. This is more than the 30 to 60
minutes first quoted, because the aircraft data has to be downloaded again.
Stage 2: 1 to 2 hours.

## Sources

- IGS terms: https://igs.org/wp-content/uploads/2020/09/IGS-Data-and-Product-Disclaimer-and-Terms-of-Use-200805.pdf
- BKG archive: https://igs.bkg.bund.de/root_ftp/IGS/obs/
- SOPAC archive: https://garner.ucsd.edu/pub/rinex/
- Line of sight formula: https://web.stanford.edu/group/scpnt/gpslab/pubs/papers/Liu_ION_ITM_2022_ADSB.pdf
