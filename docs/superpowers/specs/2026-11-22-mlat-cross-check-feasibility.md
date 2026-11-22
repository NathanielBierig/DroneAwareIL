# MLAT cross-check: feasibility (phase 6), negative result

Idea: compare an aircraft's reported ADS-B position (which depends on its own GNSS) with a multilateration position from receiver arrival times (independent of its GNSS). A mismatch would be independent evidence of GNSS trouble. The idea is unproven in the literature found; a negative result is an acceptable outcome (design doc, goal 4).

## What was tested
Count MLAT-positioned trace points inside the research regions in adsb.lol history, because the check needs aircraft that have both position types.

| Archive | Israel bbox (29 to 35.5 N, 32 to 37.5 E) | Control (46 to 50 N, 7 to 15 E) |
|---|---|---|
| Main tar, 2023-10-16 | **0** MLAT rows (584 ADS-B aircraft) | 2,371 MLAT rows, 85 aircraft; 7 with both types |
| `mlatonly` tar, 2024-10-01 | **0** MLAT points | 139,515 points, 3,321 aircraft |

The `mlatonly` archives exist only from 2024-03-20, so they cannot cover the October 2023 events.

## Result
**Not feasible over Israel with free adsb.lol data.** MLAT needs several time-synchronised receivers with overlapping coverage; none produce positions in the Israel region in either sample. Two days is a sample, not a proof for all dates, but the control shows the pipeline would see MLAT points if they existed.

## What this means
- The independent check is dropped for Israel. The validation relies on event-level and negative-control evidence only, and says so.
- It could still be demonstrated where MLAT coverage is dense (for example the Baltic, with documented interference). That is a stretch goal, not in the MVP.
- The classifier keeps MLAT-positioned rows out (`docs/DECISIONS.md`): they report NIC 0 by default and only add false positives.
