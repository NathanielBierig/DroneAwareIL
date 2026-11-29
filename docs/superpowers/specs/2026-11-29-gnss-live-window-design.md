# GNSS live window: from 30 minutes to about 2 hours (design note, for approval)

Date: 2026-11-29. Status: APPROVED 2026-11-29 by owner (2 hours, rolling store in the server proxy). Building in steps. Owner asked for a short note before the method changes.

## Problem
Live, almost every hex stays grey because few aircraft share a hex inside 30 minutes. A hex needs 5 aircraft (`COVERAGE_MIN_AIRCRAFT`) to count as observed. Owner probe: 77 aircraft, busiest hex 3.

## What I measured (estimates, one tool, five stored days)
Tool: `tools/gnss-research/measure-window.mjs` (read-only, tested). It replays stored days with the layer's own rule over rolling windows at 22 hourly snapshots (03:00 to 24:00 UTC), Israel region, 83 hexes. "Coloured" means medium or high. Rate = coloured hexes as a share of observed hexes.

| Day | Kind | 30 min | 1 h | 2 h | 3 h |
|---|---|---|---|---|---|
| 2023-10-16 observed hexes (mean) | documented event | 3.0 | 7.4 | 12.8 | 17.3 |
| 2023-10-16 coloured share | | 45% | 59% | 84% | 92% |
| 2023-09-18 observed hexes | quiet baseline | 7.7 | 15.5 | 24.6 | 31.1 |
| 2023-09-18 coloured share | | 33% | 29% | 37% | 41% |
| 2025-06-13 coloured share | event (first day of the June war) | 59% | 65% | 71% | 72% |
| 2025-06-18 coloured share | weak label | 50% | 56% | 72% | 80% |
| 2026-11-20 coloured share | quietest day | 18% | 15% | 14% | 15% |

What this says:
1. A longer window multiplies how many hexes are observed: 3.0 to 12.8 on the event day at 2 h, and 5.2 to 25.7 on the quietest day. That is the fix for "all grey".
2. It also separates event from quiet better: on 2023-10-16 the coloured share goes 45% to 84%, while the quiet days stay at 14% to 41%. At 30 minutes the event day (45%) barely beats the baseline (33%).
3. It does not make quiet days clean. Israel already reads a high share on quiet days (the absolute rule colours about a third of hexes on 2023-09-18). That is why "unusual for this area" exists, and it must stay beside the absolute level.
4. 2 h gets most of the gain; 3 h adds about 30% more observed hexes but blurs time more. I recommend **2 hours**.

Limits: five days, one rule, history rows are denser than the live feed (about 580 aircraft a day in the store versus 77 seen at one moment live), so live counts will be lower than the table. Not validated; a precision and recall run is separate.

## Proposal
1. **Window:** live window becomes 2 hours (`GNSS_WINDOW_MS`). The coverage minimum stays 5 aircraft and the one-aircraft discount stays. Replay is unchanged (it uses hourly packs; the minimum is shared, so I touch only the live constant).
2. **Where it is held:** today the window lives in the browser (`_observations` in `src/layers/gnss/index.js`), so a 2 hour window would only fill after the tab had been open for 2 hours, and every visitor would build their own. Fix: the server proxy (`server/providers/gnssIntegrity.js`) keeps a rolling store of the last 2 hours (cell, aircraft id hash, last seen, last degraded), pruned every request, and returns cell counts to the browser. It is one upstream call stream, which fits the "cache server-side, never per browser user" rule. No aircraft identifiers leave the server.
3. **Wording:** the key card and briefing say "last 2 hours", not "now". A 2 hour window blurs a short event, and the line says so.
4. **Order:** (a) pure function plus tests for the server store, (b) wire the proxy, (c) swap the constant and the labels, (d) run `measure-window.mjs` again and check the live numbers against the table.

## Not changing
Thresholds (NIC 7, NACp 8, bands 2 and 10 percent), the 5 aircraft minimum, replay packs, the "interference indicators" wording.

## Questions for the owner
- Is 2 hours the right default (3 hours also works but is slower to react)?
- OK to put a rolling store in the server proxy? It resets when the server restarts, and the layer then says "window filling" rather than showing clear.
