# Validation of the GNSS interference indicators

Re-measured 2026-12-21 (issue #58) on the method the live map uses now, with `tools/gnss-research/validation/runSmallHex.mjs`. The days, regions and data are the same as in the first report (2026-11-22, kept below under "Previous method"), so any change comes from the method. Re-running the old rule on the same data still gives exactly 92 of 124, 487 of 914 and 1 of 2368, so the data has not changed. These are interference indicators, not a diagnosis of jamming or spoofing.

## The method being measured

The harness feeds each recorded day through the server's own code. It does not re-implement the method:

- **Reads:** the day is read every two minutes, the way the server polls the feed. Each aircraft gives its latest report from the minute before (`dayReads`, the same reads the replay packs use).
- **Classifier and tally:** `normalizeGnssAircraft` (the map's per-aircraft rule), then `createGnssWindowStore` with `smallCellsNear` (`server/providers/gnssSmallHexes.js`). Each aircraft counts once per hour in every H3 resolution-5 hex whose centre is within 20 km of it.
- **What the map draws:** after every read, the store's `view()` is read the way the browser reads it. A hex needs at least 5 aircraft (counted once per hour) to be drawn. It is **solid violet** when an hour in the last 3 hours was "flagged": at least 2% of that hour's aircraft reported low accuracy, after discounting one (so at least two such aircraft). The 24 h share of low-accuracy aircraft, again with one discounted, sets its tier: up to 10% low, 10 to 20% medium, over 20% high (`shareKind`).
- **Unit:** a hex-day, one small hex on one UTC day that the map drew at some point. It counts as flagged at a cut (any tier, medium or high, high only) if the map showed it at that tier or above at any read of the day.

**Level definition.** It is one parameter (`tools/gnss-research/validation/levels.mjs`). The numbers below use the map's level on main as of 2026-12-21. Ticket #56 (branch `ticket/t59-gnss-level`, pushed, not merged) keeps that level for the map and moves the brief onto it. Measured on #56's own code (commit fe3c8295f, all 39 region-days): every number below is identical. **When #56 merges, re-run this report** (commands at the end) and check that nothing moved.

## Results side by side

The previous method used big hexes (H3 resolution 4) and one rule for the whole day: a cell with at least 10 aircraft was flagged when 10% or more of them, after discounting one, reported low accuracy at any point that day. The current method is described above.

| Measure | Previous method (2026-11-22) | Now: any solid violet | Now: medium or high |
|---|---|---|---|
| Recall on documented events (16 and 25 Oct 2023, pooled) | 92 of 124, 74.2% (65.8% to 81.1%) | 266 of 510, 52.2% (47.8% to 56.5%) | **240 of 510, 47.1% (42.8% to 51.4%)** |
| 16 Oct 2023 | 54 of 58, 93.1% | 161 of 243, 66.3% (60.1% to 71.9%) | 161 of 243, 66.3% (60.1% to 71.9%) |
| 25 Oct 2023 | 38 of 66, 57.6% | 105 of 267, 39.3% (33.7% to 45.3%) | 79 of 267, 29.6% (24.4% to 35.3%) |
| Israel on 11 ordinary days (not a negative control) | 487 of 914, 53.3% (50.0% to 56.5%) | 1225 of 3687, 33.2% (31.7% to 34.8%) | **1088 of 3687, 29.5% (28.1% to 31.0%)** |
| Documented days minus ordinary days | +20.9 points (+12.0 to +28.5) | +18.9 points (+14.3 to +23.5) | +17.5 points (+13.0 to +22.1) |
| Control region, central Europe, 13 days | 1 of 2368, 0.04% (0.0% to 0.2%) | 2774 of 14170, 19.6% (18.9% to 20.2%) | **52 of 14170, 0.4% (0.3% to 0.5%)** |
| Jammertest, Andøya, test days | 1 of 35, 2.9% | 0 of 285, 0.0% (0.0% to 1.3%) | 0 of 285, 0.0% (0.0% to 1.3%) |
| Jammertest baseline days | 0 of 26 | 0 of 213 | 0 of 213 |

All intervals are 95% Wilson intervals; differences use Newcombe's method. The hex counts are larger now because small hexes are about seven times smaller and each aircraft counts in several of them.

## What changed, in plain words

- **The lowest violet tier is not specific.** In the Alps control, one hex-day in five showed solid violet at some point. A flagged hour needs only two low-accuracy aircraft in a busy hour, and old transponders and avionics faults give Europe that much background. The previous rule needed 10% over a whole day. Read the lowest tier as "something was reported", not as interference.
- **Medium or high is the like-for-like cut, and the headline here.** Medium starts above a 10% share with one aircraft discounted; the previous rule flagged at 10% or more with one discounted. So that cut compares with the old numbers, and it is where the control stays near zero: 0.4% (52 of 14170), against the previous 0.04%. Event-day recall at that cut is 47%. The map still draws the lowest tier as solid violet too, so what users see includes the less specific "any tier" numbers.
- **Recall dropped, and so did the ordinary-day rate.** Recall fell from 74% to 47% and ordinary days from 53% to 30%, so the gap between documented and ordinary days stayed about the same (+21 points before, +18 now). Likely reasons, not measured one by one: the share now counts an aircraft once per hour rather than once per day, so an aircraft with one bad hour in a three-hour stay adds 1 of 3; small hexes include thin edge and sea hexes (the floor is 5 aircraft-hours, not 10 aircraft); and a hex also needs a flagged hour in the last 3 hours.
- **Israel is still raised on ordinary days.** Three in ten hexes reach medium or high on days with no documented event. That may be real ongoing interference (it was reported in the region before October 2023) or false alarms. We cannot tell them apart.
- **Jammertest is still a null result.** No hex near Andøya was flagged on any day, before, during or after the test. We do not know whether any civil aircraft flew within range of the test transmitters, so this neither supports nor undermines the method.

### Main's old brief level (the one #56 removes)

On main the brief took its level from a different rule: the worst single hour flagged in the last 3 hours, with the gpsjam bands per hour (2 to 10% medium, over 10% high). Measured the same way, that "high" fired on 1100 of 14170 control hex-days (7.8%, 95% CI 7.3% to 8.2%), against 5 of 14170 for the map's high. This is the disagreement #56 reports, and it backs moving the brief onto the map's level. The "any tier" numbers are the same for both rules, because both use the same flagged hour.

## Current method in detail

### All cuts, flagged at any read of the day

| Set | Cut | Flagged of tested | Rate |
|---|---|---|---|
| Tel Aviv FIR spoofing reports, 16 Oct 2023 | any tier (solid violet) | 161 of 243 | 66.3% (95% CI 60.1% to 71.9%) |
| Tel Aviv FIR navigation loss, 25 Oct 2023 | any tier (solid violet) | 105 of 267 | 39.3% (95% CI 33.7% to 45.3%) |
| **Events pooled (recall)** | any tier (solid violet) | 266 of 510 | 52.2% (95% CI 47.8% to 56.5%) |
| Israel, 11 ordinary days | any tier (solid violet) | 1225 of 3687 | 33.2% (95% CI 31.7% to 34.8%) |
| Control region, 13 days | any tier (solid violet) | 2774 of 14170 | 19.6% (95% CI 18.9% to 20.2%) |
| Events minus ordinary days | any tier (solid violet) | | +18.9 points (95% CI 14.3 to 23.5) |
| Precision in this sample (event flags of event plus control flags) | any tier (solid violet) | 266 of 3040 | 8.8% (95% CI 7.8% to 9.8%) |
| Jammertest test days | any tier (solid violet) | 0 of 285 | 0.0% (95% CI 0.0% to 1.3%) |
| Jammertest baseline days | any tier (solid violet) | 0 of 213 | 0.0% (95% CI 0.0% to 1.8%) |
| Jammertest post days | any tier (solid violet) | 0 of 35 | 0.0% (95% CI 0.0% to 9.9%) |
| Jammertest test minus baseline | any tier (solid violet) | | +0.0 points (95% CI -1.8 to 1.3) |
| Tel Aviv FIR spoofing reports, 16 Oct 2023 | medium or high | 161 of 243 | 66.3% (95% CI 60.1% to 71.9%) |
| Tel Aviv FIR navigation loss, 25 Oct 2023 | medium or high | 79 of 267 | 29.6% (95% CI 24.4% to 35.3%) |
| **Events pooled (recall)** | medium or high | 240 of 510 | 47.1% (95% CI 42.8% to 51.4%) |
| Israel, 11 ordinary days | medium or high | 1088 of 3687 | 29.5% (95% CI 28.1% to 31.0%) |
| Control region, 13 days | medium or high | 52 of 14170 | 0.4% (95% CI 0.3% to 0.5%) |
| Events minus ordinary days | medium or high | | +17.5 points (95% CI 13.0 to 22.1) |
| Precision in this sample (event flags of event plus control flags) | medium or high | 240 of 292 | 82.2% (95% CI 77.4% to 86.2%) |
| Jammertest test days | medium or high | 0 of 285 | 0.0% (95% CI 0.0% to 1.3%) |
| Jammertest baseline days | medium or high | 0 of 213 | 0.0% (95% CI 0.0% to 1.8%) |
| Jammertest post days | medium or high | 0 of 35 | 0.0% (95% CI 0.0% to 9.9%) |
| Jammertest test minus baseline | medium or high | | +0.0 points (95% CI -1.8 to 1.3) |
| Tel Aviv FIR spoofing reports, 16 Oct 2023 | high only | 131 of 243 | 53.9% (95% CI 47.6% to 60.1%) |
| Tel Aviv FIR navigation loss, 25 Oct 2023 | high only | 71 of 267 | 26.6% (95% CI 21.7% to 32.2%) |
| **Events pooled (recall)** | high only | 202 of 510 | 39.6% (95% CI 35.5% to 43.9%) |
| Israel, 11 ordinary days | high only | 756 of 3687 | 20.5% (95% CI 19.2% to 21.8%) |
| Control region, 13 days | high only | 5 of 14170 | 0.0% (95% CI 0.0% to 0.1%) |
| Events minus ordinary days | high only | | +19.1 points (95% CI 14.7 to 23.6) |
| Precision in this sample (event flags of event plus control flags) | high only | 202 of 207 | 97.6% (95% CI 94.5% to 99.0%) |
| Jammertest test days | high only | 0 of 285 | 0.0% (95% CI 0.0% to 1.3%) |
| Jammertest baseline days | high only | 0 of 213 | 0.0% (95% CI 0.0% to 1.8%) |
| Jammertest post days | high only | 0 of 35 | 0.0% (95% CI 0.0% to 9.9%) |
| Jammertest test minus baseline | high only | | +0.0 points (95% CI -1.8 to 1.3) |

The same counts sampled only at the end of each hour, a stricter reading, differ by at most a few hexes. Recall at medium or high is 238 of 510 (46.7%) and the control is 31 of 14170 (0.2%). The full output is in the harness's `summary` mode.

Precision in this sample is the event-day flags out of event-day plus control flags. It is 82.2% at medium or high (95% CI 77.4% to 86.2%) and 8.8% at any tier. It depends on how many event hexes against control hexes we chose, so it does not transfer to other conditions.

### Space weather

Leaving out the four disturbed days (Kp 5 or more: 18, 19, 25 and 26 Sep 2023) changes little. Medium or high gives Israel ordinary days 745 of 2409 (30.9%) and the control 44 of 9810 (0.4%). Neither documented day is disturbed.

### Hex-hours

The share of drawn hexes flagged at the end of each hour, any tier: documented event days 1801 of 8691 (20.7%), Israel ordinary days 12104 of 67292 (18.0%), control 12353 of 310131 (4.0%). As a cross-check, 16 Oct 2023 gives 1225 flagged of 4254 drawn hex-hours, exactly what the committed replay pack for that day shows on the map (`measure-replay-packs.mjs`).

### Per day

| Region | Day | Rows | Hexes tested | Any tier | Medium+ | High |
|---|---|---|---|---|---|---|
| israel | 2023-09-13 | 33199 | 329 | 116 | 112 | 84 |
| israel | 2023-09-14 | 38227 | 365 | 107 | 96 | 61 |
| israel | 2023-09-15 | 33257 | 347 | 141 | 96 | 41 |
| israel | 2023-09-18 | 32860 | 318 | 89 | 78 | 59 |
| israel | 2023-09-19 | 31924 | 327 | 113 | 99 | 77 |
| israel | 2023-09-20 | 34776 | 347 | 116 | 106 | 82 |
| israel | 2023-09-21 | 29830 | 315 | 126 | 121 | 103 |
| israel | 2023-09-22 | 33108 | 364 | 116 | 106 | 65 |
| israel | 2023-09-25 | 19001 | 288 | 77 | 60 | 46 |
| israel | 2023-09-26 | 37797 | 345 | 110 | 106 | 64 |
| israel | 2023-09-27 | 37648 | 342 | 114 | 108 | 74 |
| israel | 2023-10-16 | 14710 | 243 | 161 | 161 | 131 |
| israel | 2023-10-25 | 15965 | 267 | 105 | 79 | 71 |
| andoya | 2023-09-13 | 4766 | 81 | 0 | 0 | 0 |
| andoya | 2023-09-14 | 5260 | 86 | 0 | 0 | 0 |
| andoya | 2023-09-15 | 3999 | 46 | 0 | 0 | 0 |
| andoya | 2023-09-18 | 4626 | 55 | 0 | 0 | 0 |
| andoya | 2023-09-19 | 5023 | 61 | 0 | 0 | 0 |
| andoya | 2023-09-20 | 4824 | 55 | 0 | 0 | 0 |
| andoya | 2023-09-21 | 5095 | 53 | 0 | 0 | 0 |
| andoya | 2023-09-22 | 4681 | 61 | 0 | 0 | 0 |
| andoya | 2023-09-25 | 1617 | 35 | 0 | 0 | 0 |
| andoya | 2023-09-26 | 15 | 0 | 0 | 0 | 0 |
| andoya | 2023-09-27 | 17 | 0 | 0 | 0 | 0 |
| andoya | 2023-10-16 | 4754 | 59 | 0 | 0 | 0 |
| andoya | 2023-10-25 | 4803 | 53 | 0 | 0 | 0 |
| control | 2023-09-13 | 330052 | 1090 | 121 | 1 | 0 |
| control | 2023-09-14 | 345013 | 1090 | 153 | 1 | 0 |
| control | 2023-09-15 | 359614 | 1090 | 318 | 2 | 0 |
| control | 2023-09-18 | 341525 | 1090 | 71 | 0 | 0 |
| control | 2023-09-19 | 332860 | 1090 | 125 | 0 | 0 |
| control | 2023-09-20 | 344233 | 1090 | 280 | 8 | 1 |
| control | 2023-09-21 | 342297 | 1090 | 246 | 0 | 0 |
| control | 2023-09-22 | 351566 | 1090 | 122 | 8 | 2 |
| control | 2023-09-25 | 338890 | 1090 | 288 | 7 | 0 |
| control | 2023-09-26 | 325721 | 1090 | 344 | 1 | 0 |
| control | 2023-09-27 | 348216 | 1090 | 342 | 3 | 0 |
| control | 2023-10-16 | 322957 | 1090 | 263 | 21 | 2 |
| control | 2023-10-25 | 308704 | 1090 | 101 | 0 | 0 |

## What this does and does not show

- It checks the method at event and FIR level against documented events. It is not validation of any single hex: no hex-level ground truth exists.
- GPSJam, Wingbits and other NACp maps use the same ADS-B data, so agreement with them is not evidence.
- The claim it supports is: consistent with published FIR-level reports, with a strong contrast against a European control at the medium-or-high cut.

## Limits

- Neighbouring small hexes share aircraft (each aircraft counts in every hex within 20 km), and hex-days of one hex on neighbouring days are not independent. The intervals are optimistic, more so than in the previous report.
- Only two documented days, both in October 2023. Labels are day-level and FIR-level, so a flagged hex outside the affected area, or a documented day with brief interference, is counted as it falls.
- Each day runs from 00:00 UTC with nothing carried over from the day before. Live, the map counts a rolling 24 hours, so a hex's share and a late-evening flag can differ from what is measured here.
- Old transponders and avionics faults also report low accuracy. The control region measures that background in Europe, not over Israel.
- Satellite geometry (HDOP) is not controlled for. Space weather is checked by leaving days out, not modelled.
- Only one archive tar per day is used, and the feed is thinned to about one report a minute per aircraft.

## How to re-run (for example when #56 merges)

One region-day per call, so a weak machine does one at a time and a crash costs one day. The store is opened read-only.

```
node tools/gnss-research/validation/runSmallHex.mjs jobs
node tools/gnss-research/validation/runSmallHex.mjs day C:/dev/data/gnss-store.sqlite <region> <day> C:/dev/data/validation-small-hex main
node tools/gnss-research/validation/runSmallHex.mjs summary C:/dev/data/validation-small-hex main
```

Add a new level definition to `levels.mjs` and pass its name instead of `main`.

---

## Previous method (H3 resolution 4, whole-day rule), measured 2026-11-22

Kept for reference; these are the numbers the first version of this report gave. Generated from `tools/gnss-research/validation/run.mjs`. The unit is a cell-day: an H3 resolution-4 cell on one UTC day with at least 10 aircraft reporting navigation accuracy. It is flagged when at least 10% of its aircraft, after discounting one, reported low accuracy (NIC below 7 or NACp below 8).

### What this does and does not show

- It checks the method at event and FIR level against documented events. It is not validation of any single hex: no hex-level ground truth exists.
- GPSJam, Wingbits and other NACp maps use the same ADS-B data, so agreement with them is not evidence.
- The claim it supports is: consistent with published FIR-level reports.

### Recall on documented events

| Event | Flagged cell-days | Rate |
|---|---|---|
| Tel Aviv FIR spoofing reports, 16 Oct 2023 | 54 of 58 | 93.1% (95% CI 83.6% to 97.3%) |
| Tel Aviv FIR navigation loss, 25 Oct 2023 | 38 of 66 | 57.6% (95% CI 45.6% to 68.8%) |
| All events pooled | 92 of 124 | 74.2% (95% CI 65.8% to 81.1%) |

### False positives on negative controls

Control region (same days, central Europe): 1 of 2368 cell-days flagged, rate 0.0% (95% CI 0.0% to 0.2%).

Precision in this sample: 98.9% (95% CI 94.2% to 99.8%) (92 flagged positives against all flagged). Depends on the prevalence of positive cell-days in this sample, which we chose by picking events and a control region. Not transferable to other conditions.

### Israel on days outside the documented events

487 of 914 cell-days flagged across 11 days (2023-09-13, 2023-09-14, 2023-09-15, 2023-09-18, 2023-09-19, 2023-09-20, 2023-09-21, 2023-09-22, 2023-09-25, 2023-09-26, 2023-09-27): 53.3% (95% CI 50.0% to 56.5%). Not a negative control: interference over this region was reported before October 2023, so no day is assumed clean. It shows how often the indicator fires there on days with no documented event.

Documented event days minus other days: +20.9 points (95% CI +12.0 points to +28.5 points). When the other-days rate is high, a flagged cell-day over this region is weak evidence of an event-specific cause: the indicator also fires there on ordinary days. The strongest contrast is this region against the control region.

### Jammertest 2023, Andøya, Norway: same place before, during and after

| Period | Flagged cell-days | Rate |
|---|---|---|
| Test days | 1 of 35 | 2.9% (95% CI 0.5% to 14.5%) |
| Baseline days | 0 of 26 | 0.0% (95% CI 0.0% to 12.9%) |
| Post days | 0 of 4 | 0.0% (95% CI 0.0% to 49.0%) |

Test minus baseline: +2.9 points (95% CI -10.2 points to +14.5 points). Test minus post: +2.9 points (95% CI -46.2 points to +14.5 points).

### Position jumps (a spoofing-like indicator)

A jump is a pair of consecutive ADS-B positions of one aircraft that imply more than 700 m/s over more than 10 km within 5 minutes: no aircraft can fly that. It means the reported position changed implausibly. A spoofing source, a receiver fault and a bad decode all look the same, so a jump is an indicator, not a diagnosis.

| Group | Position pairs | Jumps | Aircraft with a jump | Jump rate |
|---|---|---|---|---|
| Tel Aviv FIR spoofing reports, 16 Oct 2023 | 58404 | 28 | 23 | 0.048% (95% CI 0.033% to 0.069%) |
| Tel Aviv FIR navigation loss, 25 Oct 2023 | 63663 | 23 | 18 | 0.036% (95% CI 0.024% to 0.054%) |
| Control region (all days) | 17359531 | 26 | 13 | 0.00015% (95% CI 0.00010% to 0.00022%) |
| Israel, other days (not a negative control) | 1435903 | 294 | 180 | 0.020% (95% CI 0.018% to 0.023%) |

Israel on days outside the documented events. Not a negative control: interference over this region was reported before October 2023, so no day is assumed clean.

#### Where the jumps end

No place recurred as a jump endpoint on two or more documented days.

#### Jamming-like and spoofing-like indicators together

Tested cell-days on the documented days (at least 10 aircraft). The accuracy indicator and the jump indicator can disagree: an aircraft whose receiver believes a false position can report good accuracy while jumping.

| Combination | Cell-days |
|---|---|
| Low accuracy and a position jump | 31 |
| Low accuracy only | 61 |
| Position jump only | 1 |
| Neither | 31 |

### Space weather

Geomagnetic activity can degrade GNSS, so a flagged cell-day on a disturbed day is weaker evidence of interference. A day is disturbed when its highest 3-hour Kp is at least 5. Kp: GFZ German Research Centre for Geosciences (Matzka et al., 2021), CC BY 4.0.

| Day | Max Kp | Disturbed |
|---|---|---|
| 2023-09-13 | 4.7 | no |
| 2023-09-14 | 4.3 | no |
| 2023-09-15 | 3.0 | no |
| 2023-09-18 | 5.0 | yes |
| 2023-09-19 | 6.3 | yes |
| 2023-09-20 | 3.7 | no |
| 2023-09-21 | 2.7 | no |
| 2023-09-22 | 3.3 | no |
| 2023-09-25 | 5.3 | yes |
| 2023-09-26 | 5.0 | yes |
| 2023-09-27 | 3.7 | no |
| 2023-10-16 | 2.0 | no |
| 2023-10-25 | 1.7 | no |

#### Sensitivity: disturbed days excluded

Excluded days: 2023-09-18, 2023-09-19, 2023-09-25, 2023-09-26.

- Pooled recall: 92 of 124 cell-days, 74.2% (95% CI 65.8% to 81.1%).
- Control false positives: 1 of 1641 cell-days, 0.1% (95% CI 0.0% to 0.3%).
- Jammertest 2023, Andøya, Norway: test 0 of 20 (0.0%), baseline 0 of 26 (0.0%), post no data (no data). Test minus baseline: +0.0 points (95% CI -12.9 points to +16.1 points).

### Limits

- Cell-days of one cell on neighbouring days are not independent, so the intervals are optimistic.
- Labels are day-level and FIR-level. A flagged cell-day outside the exact affected area, or a documented day with brief interference, is counted as it falls.
- Old transponders and avionics faults also report low accuracy. The control region measures that background in Europe, not over Israel.
- Israel was saturated on the documented days, so spatial contrast within the region is small; the evidence is the contrast with the control and, for the controlled test, with the baseline.
- Satellite geometry (HDOP) is not controlled for: no free historical almanac source was verified. Space weather is checked by exclusion, not modelled.
- Only one archive tar per day is used; sample sizes may be understated.

Awareness only, not for flight decisions.
