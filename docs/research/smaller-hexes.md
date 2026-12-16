# Can the GNSS hexes be smaller? (issue #39)

Measured 2026-12-14. No change to the app. Script: `tools/gnss-research/measure-hex-size.mjs`.

## Short answer

Yes, technically. But do not shrink the main hexes: there are not enough aircraft to fill small ones. Keep today's hexes, and when you zoom in on a purple one, show **where inside it the low-accuracy reports were**. About one ticket.

## Today

- Hex size is H3 resolution 4 (`GNSS_H3_RESOLUTION` in `src/layers/gnss/records.js`): about 1,770 km2, about 45 km across. It was copied from gpsjam.org, which draws the whole world, which is why it looks huge on Israel.
- The next step down is resolution 5: 7 small hexes per big one, about 250 km2, about 17 km across. H3 has nothing in between.
- Our data allows it. The server gets every aircraft's position and only then puts it in a hex.

## What we measured

Eight recorded days (2023 to 2026) from our adsb.lol store, counted the way the live server counts: one read every 120 s, one tally per hex per hour, summed over 24 h. "Israel box" is 29.5 to 33.3 N, 34.2 to 35.7 E. Numbers are averages over the days.

| Israel box | Today (res 4) | One step smaller (res 5) |
| --- | --- | --- |
| Hexes in the box | 30 | 208 |
| Aircraft in a typical hex, one hour (median) | 2 | 1 |
| Aircraft in a typical hex, 24 h (median) | 13 | 5 |
| Hexes drawn (5+ aircraft, or flagged) | 22 | 56 |
| Share of the box's area drawn | 75% | 27% |
| Drawn hexes resting on fewer than 10 aircraft | 25% | 41% |
| Purple (flagged) hexes | 8 | 13 |
| Purple area | 16,000 km2 | 3,800 km2 |

The whole map region (with sea and neighbours) shows the same pattern: drawn area falls from 73% to 30%.

**Treat these as the best case for small hexes.** The one real live history file on this machine (only a few scattered hours, so weak evidence) is much thinner: a median of 1 aircraft per big hex per hour, and 5 or more aircraft in only 5% of hex-hours (the simulated archive: 27%, whole region).

## What goes wrong with small hexes everywhere

- **The map goes mostly blank.** It would show well under half the area it shows now. Blank does not mean clear, and more blank is easier to misread.
- **Warnings get lost.** A hex turns purple when 2 or more aircraft in it report low accuracy in the same hour. Split the hex and those two often land in different small hexes. In the Israel box about 1 in 4 purple hex-hours at 120 s reads (24%), and 15% at 60 s, had **no** purple small hex under it.
- **Spotty picture.** Inside a purple big hex, the 7 small ones would be on average (Israel box): 23% purple, 23% looking normal, 20% too few aircraft, 34% no aircraft. A "normal" small hex next to a purple one mostly reflects which aircraft flew where, not a real gap in interference.
- **The strength levels stop working.** A small hex usually holds 1 or 2 aircraft an hour. Any hex with fewer than 10 aircraft and 2 degraded ones (two old transponders are enough) reads over 10%, the top level. The middle level needs 10 or more aircraft, so it nearly disappears.
- One faulty aircraft alone still cannot turn a hex purple: the first degraded aircraft is discounted.
- **Looks more precise than it is.** A hex marks where the *aircraft* were, never where a transmitter is. Aircraft at altitude can be hit from far away, and spoofed positions are false places.

## Data size

- About 2.4 to 2.9 times more hourly tallies, and about 3 times more drawn hexes (measured).
- A saved tally is about 124 bytes. The browser fetches the hex list once a minute, so expect it to grow from tens of KB to around 100 KB or more per fetch (estimate, not measured).
- A few hundred polygons should be fine to draw (estimate, not tested in the app).

## Options

1. **Small hexes everywhere.** Not recommended, for the reasons above. It also means rebuilding the replay packs and the September 2023 baseline, which are stored at res 4 (with a 10-aircraft minimum that few small hexes would meet).
2. **Split only where data is dense.** A big hex splits when 4 or more of its 7 children have 10+ aircraft in 24 h. Only about 10% of Israel-box hexes qualify (17% region-wide, 23% with 60 s reads). Across the whole region, 104 of 243 flagged hex-days qualified, but the hexes dense on most days sit largely over the sea, Sinai and the south-west. Mixed sizes are also harder to read.
3. **Detail inside purple hexes (recommended).** The big hex keeps the verdict, so nothing is lost and it still matches gpsjam, replay and the baseline. When zoomed in (or clicked), shade the small hexes where the low-accuracy reports came from. Leave the others empty, never "clear". Label it as "where the aircraft were when they reported it, not where the source is".

## Effort (estimates)

**Option 3: about half a day of session work, after you approve a short design note** (the repo's rule for anything new).

- Server: keep a second, res 5 tally of degraded reports beside the res 4 one.
- Saved history: the file is version 1 and checked on load, so this needs a new version and a way to read old files.
- `/api/gnss-integrity` answer changes shape.
- Browser: small shading for purple hexes at close zoom, plus a line in the hex card and the key, in Hebrew and English.
- Tests for all of it.
- Live view only at first; recorded days would need new replay packs.

**Option 1** looks like one constant but is not: coverage, the briefing inputs, replay packs, the September 2023 baseline and the day aggregates all assume res 4.

One thing to decide in the design note: a small hex with a single aircraft in it says something about that one aircraft. The replay packs never publish degraded counts below 5 aircraft. The detail view should carry no counts, only shading, and only inside a big hex-hour that is already purple (so 2 or more degraded aircraft).

## Follow-up: give each aircraft a radius (for example 30 km)?

The idea: every small hex within R km of an aircraft gets that aircraft's reading.

**No official source for 30 km, or any radius around an aircraft, turned up in a few web searches.** What does exist measures something else:

- [FAA GPS test advisory, Yuma, 17 to 20 August 2026](https://www.faasafety.gov/files/notices/2026/Aug/YPG_AZ_26-20_GPS_Flight_Advisory.pdf) (read directly): GPS may be unavailable within 251 NM (465 km) of the test site at FL400 and above, and 133 NM (246 km) at 50 ft above ground. Other FAA advisories seen only in search summaries range from 22 NM to 363 NM. This is a radius around a known *transmitter*, not around an aircraft, and it differs from test to test.
- The NIC value an aircraft sends does carry a radius, but it is how unsure the aircraft is of its own position, not how far interference reaches.
- [EASA's GNSS bulletin](https://ad.easa.europa.eu/blob/EASA_SIB_2022_02_R3.pdf/SIB_2022-02R3_1) came up with no fixed km figure in the search summary (not read in full).

**Measured** on the same 8 days, Israel box, one read per 120 s (`tools/gnss-research/measure-hex-radius.mjs`):

| | Area drawn | Purple area |
| --- | --- | --- |
| Today's big hexes | 75% | 16,000 km2 |
| Small hexes, no radius | 27% | 3,800 km2 |
| Radius 10 km | 26% | 4,000 km2 |
| Radius 20 km | 48% | 10,400 km2 |
| Radius 30 km | 64% | 17,500 km2 |

- A 30 km circle is about 2,800 km2, **bigger than today's hex** (1,770 km2, the same area as a circle of about 24 km). The edges look finer but the information is coarser.
- The radius sets how much of the map turns purple. A number we pick ourselves decides the picture.
- One aircraft fills about ten small hexes, so a group of purple hexes is not several pieces of evidence.

**View:** not as a statement about where interference is. If the rounder look is wanted, the defensible wording is "display choice, not a measured range", with a radius of about 24 km so each aircraft covers the same area as one gpsjam hex. gpsjam is a public method, not an official authority.

### Second test: radius with a share score (owner: 20 to 25 km)

The table above keeps today's rule (2 degraded aircraft turn a hex purple). A better use of a radius is a **share**: of the aircraft within R km, how many reported low accuracy. To test it, a fifth of the aircraft were hidden at a time and predicted from the others in the same hour (`tools/gnss-research/measure-radius-skill.mjs`, 56,144 hidden reports). Lower error is better (Brier score).

| Rule | Error, all reports | Error, where every rule has data | Reports with any data |
| --- | --- | --- | --- |
| Day average everywhere (no map) | 0.0939 | 0.0867 | 100% |
| Today's big hex | 0.0844 | 0.0766 | 91% |
| Small hex only | 0.0869 | 0.0773 | 74% |
| Radius 10 km | 0.0863 | 0.0776 | 78% |
| Radius 15 km | 0.0848 | 0.0764 | 86% |
| Radius 20 km | 0.0841 | 0.0762 | 90% |
| Radius 25 km | 0.0836 | 0.0762 | 92% |
| Radius 30 km | 0.0838 | 0.0770 | 94% |
| Radius 50 km | 0.0861 | 0.0809 | 97% |

- **20 to 25 km with a share score is at least as accurate as today's hex, and can be drawn on small hexes.** It also has data where plain small hexes do not (90 to 92% against 74%). This is a measured reason for the radius, from our own data, not an official one.
- The gain over today's hex is about 1% or less: treat it as "as good", not "better". No significance test was run, and the radius was picked on the same 8 days.
- Detail finer than about the radius is smoothing, not measurement.
- It changes the rule from purple or not to a strength scale, so it needs a design note.

## Limits of this measurement

- The archive is not the live feed. Reads were simulated from recorded traces.
- The research store has no `gpsOkBefore` flag (aircraft that just lost GPS), so live flags may be somewhat more frequent.
- "Purple" here counts any flagged hour in a calendar day, not the app's 3-hour "recent" look.
- Days are spread unevenly (2023 has the most traffic).

Run it again (the store is opened read-only):

```powershell
node tools/gnss-research/measure-hex-size.mjs C:/dev/data/gnss-store.sqlite 120
```
