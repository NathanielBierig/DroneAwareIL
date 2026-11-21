# Roadmap and autonomy rules

Estimates are mine, in active hours. Scope is the agreed MVP: GNSS interference analysis, depth over breadth.

## Autonomy policy (so overnight work does not stall)

Stop and ask ONLY for:
1. A hard-rule conflict (see CLAUDE.md), for example anything that would show military positions.
2. Anything irreversible or outward facing: force pushes, deleting data outside this repo, changes through connectors or external services, spending money, new credentials.
3. A scope change (adding or dropping a Tier item), or the go/no-go test returning NO-GO.
4. Design-doc approval, before any product code (CLAUDE.md workflow rule).

For everything else, do not stop:
- Pick the sensible default, write it in `docs/DECISIONS.md` as "my call" with the reason, and continue.
- If a task is blocked by missing data or access, use its listed fallback below, log it in `docs/STATUS.md` under open questions, and move to the next phase.
- Never invent data to get past a blocker. Show "no data" instead.
- Small commits, each pushed. Update `docs/STATUS.md` at the end of every phase.
- If two tasks in a row fail the same way, stop, write down what was tried, and switch to the next phase instead of looping.

## Phases

| # | Phase | Exit criterion | Est. h | Fallback if blocked |
|---|---|---|---|---|
| 0 | Go/no-go test plus design doc | Verdict and doc committed; user approval | 3 to 5 | NO-GO: stop and report |
| 1 | Hide upstream layers, bbox constant, military layers off, `sources.md`, `STATUS.md` | App boots with only the kept layers; tests pass | 4 to 6 | Hide by unregistering, never delete |
| 2 | Crewed aircraft (low-altitude filter, military filter) plus receiver-coverage layer | Layers render; empty is shown as "no data" | 6 to 8 | Coverage from receiver count per hex |
| 3 | GNSS history pipeline: archive to hex-by-time store in `C:\dev\data`, baseline | Day 2023-10-16 reproduces the test result | 8 to 12 | Fewer days, same method |
| 4 | Validation harness: events A, B and control C, precision and recall, one-page limits write-up | Numbers and write-up committed | 10 to 14 | Report recall only, state that precision is unmeasured |
| 5 | Confounders: satellite geometry (HDOP from almanac), space weather baseline | Anomalies recomputed with controls; effect reported | 5 to 8 | Space weather only |
| 6 | MLAT vs reported-position independent check | Result committed, positive or negative | 6 to 10 | Report a negative result honestly |
| 7 | Jamming vs spoofing signatures | Classifier scored on the documented Beirut-type example | 8 to 12 | Label as "indicator, type unknown" |
| 8 | Weather, thin: METAR/TAF and Open-Meteo wind | Briefing can read it; forecasts labeled | 4 to 6 | METAR only |
| 9 | Go/No-Go briefing, the hero feature | One-page briefing from GNSS plus weather, with the awareness-only notice | 10 to 14 | Text briefing without map |
| 10 | Polish, README, demo, final write-up | Fresh clone runs; README explains method and limits | 4 to 6 | none |

Stretch, only after phase 10: no-fly zones (CAAI export terms unknown, so show "no data" outside Israel), reference lines (published ceasefire lines only), historical replay UI, source localization, local ADS-B receivers.

## Order rationale
Phases 3 to 7 are the original work and the resume value. Phases 1, 2 and 8 are plumbing. If time runs short, cut from the bottom of the table, not the middle.
