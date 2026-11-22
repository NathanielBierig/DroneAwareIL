# Validation of the GNSS interference indicators

Generated 2026-11-22 from `tools/gnss-research/validation/`. The unit is a cell-day: an H3 resolution-4 cell on one UTC day with at least 10 aircraft reporting navigation accuracy. It is flagged when at least 10% of its aircraft, after discounting one, reported low accuracy (NIC below 7 or NACp below 8). These are interference indicators, not a diagnosis of jamming or spoofing.

## What this does and does not show

- It checks the method at event and FIR level against documented events. It is not validation of any single hex: no hex-level ground truth exists.
- GPSJam, Wingbits and other NACp maps use the same ADS-B data, so agreement with them is not evidence.
- The claim it supports is: consistent with published FIR-level reports.

## Recall on documented events

| Event | Flagged cell-days | Rate |
|---|---|---|
| Tel Aviv FIR spoofing reports, 16 Oct 2023 | 54 of 58 | 93.1% (95% CI 83.6% to 97.3%) |
| Tel Aviv FIR navigation loss, 25 Oct 2023 | 38 of 66 | 57.6% (95% CI 45.6% to 68.8%) |
| All events pooled | 92 of 124 | 74.2% (95% CI 65.8% to 81.1%) |

## False positives on negative controls

Control region (same days, central Europe): 1 of 2368 cell-days flagged, rate 0.0% (95% CI 0.0% to 0.2%).

Precision in this sample: 98.9% (95% CI 94.2% to 99.8%) (92 flagged positives against all flagged). Depends on the prevalence of positive cell-days in this sample, which we chose by picking events and a control region. Not transferable to other conditions.

## Israel on days outside the documented events

487 of 914 cell-days flagged across 11 days (2023-09-13, 2023-09-14, 2023-09-15, 2023-09-18, 2023-09-19, 2023-09-20, 2023-09-21, 2023-09-22, 2023-09-25, 2023-09-26, 2023-09-27): 53.3% (95% CI 50.0% to 56.5%). Not a negative control: interference over this region was reported before October 2023, so no day is assumed clean. It shows how often the indicator fires there on days with no documented event.

Documented event days minus other days: +20.9 points (95% CI +12.0 points to +28.5 points). When the other-days rate is high, a flagged cell-day over this region is weak evidence of an event-specific cause: the indicator also fires there on ordinary days. The strongest contrast is this region against the control region.

## Jammertest 2023, Andøya, Norway: same place before, during and after

| Period | Flagged cell-days | Rate |
|---|---|---|
| Test days | 1 of 35 | 2.9% (95% CI 0.5% to 14.5%) |
| Baseline days | 0 of 26 | 0.0% (95% CI 0.0% to 12.9%) |
| Post days | 0 of 4 | 0.0% (95% CI 0.0% to 49.0%) |

Test minus baseline: +2.9 points (95% CI -10.2 points to +14.5 points). Test minus post: +2.9 points (95% CI -46.2 points to +14.5 points).

## Position jumps (a spoofing-like indicator)

A jump is a pair of consecutive ADS-B positions of one aircraft that imply more than 700 m/s over more than 10 km within 5 minutes: no aircraft can fly that. It means the reported position changed implausibly. A spoofing source, a receiver fault and a bad decode all look the same, so a jump is an indicator, not a diagnosis.

| Group | Position pairs | Jumps | Aircraft with a jump | Jump rate |
|---|---|---|---|---|
| Tel Aviv FIR spoofing reports, 16 Oct 2023 | 58404 | 28 | 23 | 0.048% (95% CI 0.033% to 0.069%) |
| Tel Aviv FIR navigation loss, 25 Oct 2023 | 63663 | 23 | 18 | 0.036% (95% CI 0.024% to 0.054%) |
| Control region (all days) | 17359531 | 26 | 13 | 0.00015% (95% CI 0.00010% to 0.00022%) |
| Israel, other days (not a negative control) | 1435903 | 294 | 180 | 0.020% (95% CI 0.018% to 0.023%) |

Israel on days outside the documented events. Not a negative control: interference over this region was reported before October 2023, so no day is assumed clean.

### Where the jumps end

No place recurred as a jump endpoint on two or more documented days.

### Jamming-like and spoofing-like indicators together

Tested cell-days on the documented days (at least 10 aircraft). The accuracy indicator and the jump indicator can disagree: an aircraft whose receiver believes a false position can report good accuracy while jumping.

| Combination | Cell-days |
|---|---|
| Low accuracy and a position jump | 31 |
| Low accuracy only | 61 |
| Position jump only | 1 |
| Neither | 31 |

## Space weather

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

### Sensitivity: disturbed days excluded

Excluded days: 2023-09-18, 2023-09-19, 2023-09-25, 2023-09-26.

- Pooled recall: 92 of 124 cell-days, 74.2% (95% CI 65.8% to 81.1%).
- Control false positives: 1 of 1641 cell-days, 0.1% (95% CI 0.0% to 0.3%).
- Jammertest 2023, Andøya, Norway: test 0 of 20 (0.0%), baseline 0 of 26 (0.0%), post no data (no data). Test minus baseline: +0.0 points (95% CI -12.9 points to +16.1 points).

## Limits

- Cell-days of one cell on neighbouring days are not independent, so the intervals are optimistic.
- Labels are day-level and FIR-level. A flagged cell-day outside the exact affected area, or a documented day with brief interference, is counted as it falls.
- Old transponders and avionics faults also report low accuracy. The control region measures that background in Europe, not over Israel.
- Israel was saturated on the documented days, so spatial contrast within the region is small; the evidence is the contrast with the control and, for the controlled test, with the baseline.
- Satellite geometry (HDOP) is not controlled for: no free historical almanac source was verified. Space weather is checked by exclusion, not modelled.
- Only one archive tar per day is used; sample sizes may be understated.

Awareness only, not for flight decisions.
