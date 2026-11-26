# GNSS interference indicators: first validation run and limits (2026-11-26)

Awareness only, not for flight decisions. Everything here is an estimate from one run on a thin sample. The map shows interference INDICATORS, never "jamming" or "spoofing" as fact.

## What was run
The v2 classifier (+15 points over the September 2023 reference days, 3 reference days minimum) and the area labels (`src/layers/gnss/labels.js`) on 9 days from the local store. Script: scratchpad `dayReport.mjs` (not committed; uses `aggregateDayFromStore`, `classifyCellsV2`, `labelRegion`). Thresholds were frozen before this run (5 aircraft per position cluster, 8,000 ft altitude spread, +15 points).

| Day | Role and label quality | Thin cells | Flagged by the old 10% rule | Unusual (v2) | Largest position cluster | Region label |
|---|---|---|---|---|---|---|
| 2023-10-16 | documented event (solid) | 41 of 99 | 54 | 37 | 57 aircraft, 9 hours | mixed |
| 2023-10-25 | documented event (solid) | 56 of 122 | 38 | 12 | 18 aircraft, 5 hours | mixed |
| 2025-06-13 | context day, no source | 42 of 80 | 27 | 12 | none | jamming-like |
| 2025-06-18 | positive, WEAK label (Gulf shipping source) | 30 of 79 | 43 | 23 | 5 aircraft, 1 hour | mixed |
| 2025-10-21 | "comparison", NOT verified quiet | 26 of 89 | 11 | 3 | 25 aircraft, 4 hours | mixed |
| 2026-02-28 | positive, period-level label, civil airspace mostly closed | 34 of 84 | 17 | 7 | none | jamming-like |
| 2026-11-20 | quietest day held | 24 of 85 | 7 | 0 | 17 aircraft, 2 hours | mixed (absolute), spoofing-like (unusual) |
| 2023-09-13, 09-14 | baseline days | 41, 43 | 47, 49 | 12, 2 | none | jamming-like |

## What this shows (and does not)
1. **The cell-level "unusual" view behaves as designed.** It flags far fewer cells than the old rule on quiet days (2026-11-20: 0 of 85, old rule 7) and the most on the strongest documented day (2023-10-16: 37). Two documented days is not enough to report precision or recall.
2. **The REGION label is weak and must not be read as a signal.** Every day gets "jamming-like" or "mixed", including two ordinary September 2023 baseline days. The reason is that one flagged cell is enough. A label that is always on carries no information. Needs a fix before it is shown as a headline (for example a minimum share of observed cells, or cell-level labels only). The thresholds for that fix must be chosen on principle, not tuned on these nine days.
3. **Position clusters fire on 2025-10-21 and 2026-11-20, days I expected to be quiet.** Either the region has chronic spoofing-like reporting since 2024 (OPSGROUP names Beirut, Amman and Cairo as places false positions pile up on) or the feed has an artifact. Not resolved. Until it is, a cluster is "a place many aircraft reported the same position", not an event.
4. **2026-02-28 shows no cluster and few flags.** Israeli civil airspace was largely closed that day, so there were few civil tracks. Absence here is not clear skies.
5. **The three new days do not add solid evidence.** 2025-06-18 and 2026-02-28 have period-level or non-Israeli sources, 2025-10-21 has no source. They count as "indicators seen on days with weak labels".

## Limits
- ADS-B reports accuracy, not cause. Old transponders, avionics faults and satellite geometry also lower accuracy (Alps control: 7 to 12% of aircraft on ordinary days).
- The feed is a thinned sample (about one report a minute per aircraft) and barely sees drone altitudes: only 20 of 166 hexes ever had a report at or below 1,000 ft. "No indicators" never means clear.
- The September 2023 baseline is itself an interfered period. "Unusual" hides a chronic problem, so it always sits beside the absolute level.
- Clusters and "unusual" are day level and do not move with the hour slider.
- Only two documented days have a solid source. A real precision and recall figure needs about 10 documented and 10 verified comparison days.
- Source localization is deliberately not built: ADS-B cannot locate an emitter.

## Next
Fix the region label rule; find a sourced quiet day and two sourced Israeli-airspace event days; check the 2026-11-20 and 2025-10-21 clusters against a second archive to rule out a feed artifact.
