# GNSS go/no-go test report (2026-11-22)

Question: does one day of archived ADS-B over the eastern Mediterranean show NIC/NACp interference indicators that separate cleanly from a control region?

## Verdict: GO (with the caveats below)

Pass criteria were fixed BEFORE looking at results: GO if at least 3 cells in the Israel bbox have at least 10 aircraft and at least 10% flagged, and the control region has none.

## Setup
- Data: adsb.lol `globe_history_2023`, release `v2023.10.16-planes-readsb-prod-0` (1.8 GB tar, 50,615 aircraft traces, 43.0 M points). The tar ships a `LICENSE-cc0.txt`.
- Regions: Israel bbox 29 to 35.5 N, 32 to 37.5 E. Control: 46 to 50 N, 7 to 15 E (Alps, southern Germany, Austria), same day.
- Classifier: the upstream rule (`gev-nic-nacp-v2`), NIC < 7 (except NIC 0 with NACp >= 10) or NACp < 8, only ADS-B DO-260 versions 1 and 2. gpsjam cell formula `100 * max(0, bad - 1) / total` on H3 resolution 4, unique aircraft per cell over the whole day.
- Scripts: `tools/gnss-research/scan-day.mjs` and `summarize-day.mjs`. Raw data stays in `C:\dev\data`.

## Results (estimates from one day)
| | Israel bbox | Control |
|---|---|---|
| Trace points in region | 58,781 | 1,291,308 |
| Points with a detail block | 14,710 | 322,957 |
| Detail points with `nac_p` | 14,216 (97%) | 318,419 (99%) |
| Cells with >= 10 aircraft | 58 | 182 |
| Cells >= 10% flagged | **54** | **0** |
| Cells >= 25% flagged | 40 | 0 |
| Cells >= 50% flagged | 17 | 0 |
| Highest cell | 82.6% | 4.6% |

Robustness: excluding MLAT-positioned points leaves Israel unchanged (54 hot cells) and makes the control cleaner (cells >= 2%: 34 down to 4). MLAT points are therefore excluded from the classifier in our pipeline.

Spatial and time structure in Israel:
- Clean cells exist: Sinai and Gulf of Aqaba (28.9 N 33.0 E, 4.5%), southern Jordan (29.7 N 36.0 E, 0%), Egypt coast (32.8 N 31.8 E, 0%). The hottest cells are the Israeli coast and the Jerusalem and Jordan Valley area (76 to 83%).
- Flagged share by hour (UTC) swings from 13% to 64%, peaking at 18:00 UTC. The control stays flat at 0 to 4% all day.

## Caveats (read before trusting the headline)
1. **One day.** This is a feasibility test, not validation.
2. **Near region-wide saturation.** 54 of 58 Israel cells are hot, so there are few "zones" in the GPSJam sense. The value lies in gradients, the hourly pattern, and the spoofing signature, not in a binary map.
3. **Thin sampling.** Only some trace points carry the detail block with NIC/NACp, so per-cell counts are small and Israel has about 20x fewer samples than the control.
4. **Abnormal baseline.** 16 Oct 2023 is nine days after 7 Oct 2023; traffic over Israel was far from normal.
5. **Not cause.** These are interference indicators. Old transponders and avionics faults also report low values, and the control's 1 to 4% is that background.
6. **Control caveat.** The first run showed one control cell at 9.3% (46.1 N 13.2 E, 43 aircraft). It was MLAT-driven: with MLAT points excluded the control maximum is 4.6%.
7. **Archive licence.** The tar carries a CC0 notice while CLAUDE.md records adsb.lol as ODbL; re-verify in `docs/sources.md`.
