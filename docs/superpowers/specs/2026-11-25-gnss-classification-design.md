# GNSS interference: jamming-like vs spoofing-like, unusual-for-this-area, coverage (DRAFT, needs owner approval)

Date: 2026-11-25. Status: draft written while the owner was away. Nothing in `src/` is built from it. The only code written is research tooling in `tools/gnss-research/` (read-only on the history store). Sources are in `docs/sources.md` (section "GNSS jamming vs spoofing from ADS-B"). Wording rule throughout: "interference indicators", never "jamming" or "spoofing" as fact. Every number below is my measurement from `C:\dev\data\gnss-store.sqlite` (18 days) and is an estimate, not proof. Awareness only, not for flight decisions.

## Big picture
1. Today the layer only reads NIC and NACp. That finds degraded accuracy, which is jamming-like. It is **blind to spoofing-like cases**: at the fixed positions I found, 70 of 84, 25 of 29 and 22 of 26 aircraft reported good accuracy while reporting a position that is not where aircraft fly. The literature says the same (see below).
2. A second, cheap family of indicators uses **where aircraft say they are**: many aircraft reporting the same exact position at very different altitudes, and position jumps that land in one place. On the days I tested, it fired on both documented event days, on 0 of 11 September baseline days and on 0 of 18 control days. That is a small sample, but it is the strongest separation I measured.
3. The accuracy level alone cannot show an event in Israel: ordinary days already flag about 58 percent of cell-days. A "compared with this area's normal" look (v2) cuts that to about 10 percent and keeps about 43 percent of documented-day cells. It must sit beside the absolute level, not replace it.
4. The feed barely sees drone altitudes. In a 7-day baseline, only 20 of 166 hexes ever had a report at or below 1,000 ft. A coverage view must say so, or "no indicators" will be read as "clear".
5. I recommend **not** building source localization. ADS-B fields cannot locate an emitter, and jammers are mostly military assets, so a pin on the map would break the hard rule on military positions.

## What public sources say (all cited in docs/sources.md, verification level recorded there)
- GPSJam: share of aircraft per hex over 24 h with low accuracy, one bad aircraft discounted. The author says the map cannot tell the cause. Our current layer uses the same idea.
- EASA SIB 2022-02R4: jamming and spoofing are discussed as "suspected", effects of one can look like the other, spoofing is harder for crews to detect.
- OPSGROUP 2024 guide and SKYbrary: spoofing is often preceded by jamming, and spoofed-to positions pile up on fixed points (Beirut, Tel Aviv, Cairo, Amman named). Pilot reports are the main evidence.
- Frontier SI and Aireon white paper (vendor, landing page read only) and Park, Lee, Son (IEEE Sensors Letters 2026, abstract only): spoofing leaves track discontinuities and impossible dynamics while quality indicators stay high (over 99 percent of confirmed anomalies in the second paper). Receiver timestamp differences can fake speed spikes, so a jump needs a second check.
- Emitter location needs RF measurements (LEO papers: Murrian et al., Clements et al.), not ADS-B accuracy fields. MLAT or time-of-arrival residuals (Sensors 2021) need a receiver network we do not have.

What the store cannot do: it holds NIC, NACp, position, altitude, source type and DO-260 version per report. It has **no NACv, SIL, SDA, baro versus geometric altitude, per-report ground speed, or receiver id**. Those indicators from the brief cannot be measured here. The store is also a thinned sample (about one report a minute per aircraft).

## What I measured (Israel region, 2023-09 baseline days, 2 documented days, control = Alps, 18 days)
Script: `tools/gnss-research/classification/measure.mjs`, summary `daySeparation.mjs`, JSON in `C:\dev\data\gnss-classification-2026-11-25.json`.

| Indicator (day level) | Documented days (16 Oct, 25 Oct 2023) | September baseline range (11 days) | Separates? |
|---|---|---|---|
| Aircraft with low accuracy | 69.5%, 39.8% | 35.8% to 51.9% | No (25 Oct inside the range) |
| Reports with low accuracy | 29.3%, 11.5% | 8.0% to 18.6% | No (25 Oct inside) |
| Reports with NIC 0 | 19.8%, 6.7% | 5.1% to 11.7% | No (25 Oct inside) |
| Jumps per million position pairs | 479, 361 | 108 to 338 | Barely (361 vs 338, not robust) |
| Aircraft landing in a jump attractor (3+ aircraft in a 1 km bin) | 10, 13 | 0 | Yes |
| Largest shared fixed point (aircraft, exact position, altitude spread 8,000 ft or more) | 57, 18 | 0 | Yes |

Day rule "an attractor or a fixed point of 5 or more aircraft": documented days 2 of 2 (95% CI 34 to 100%), September baseline days 0 of 11 (CI 0 to 26%), control days 0 of 18 (CI 0 to 18%). Context days with no source recorded in `events.json` (2024-04-04, 04-13, 04-14, 2025-06-13, 2026-11-20): 4 of 5 fire. Two positives is a tiny sample: read this as "separates in this sample", not as a performance figure.

Things the numbers show that I did not expect:
- **The attractors sit on airports.** 16 Oct 2023: 10 aircraft jumped into one 1 km bin 0.8 km from Ben Gurion airport's reference point. 25 Oct 2023: bins at Beirut (0.4 km from the airport reference point) and near Cairo. April 2024: the same Beirut and Cairo bins again. This agrees with OPSGROUP's published "spoofed-to" places. (Airport reference points are from my memory, approximate, not re-checked against a source.)
- **A quiet-looking day is not quiet.** 2026-11-20 has 6.2% degraded reports (the quietest day we hold) and no accuracy signal, yet 17 aircraft at altitudes from 2,675 to 41,025 ft reported the same exact position 0.8 km from Queen Alia airport (Amman). The accuracy layer would show calm there. This could be a real spoofing-like pattern or a data artifact. I have not ruled out an artifact (a decode or feed quirk), so it is a lead, not a finding.
- **My first fixed-point metric was wrong and I fixed it.** Aircraft on the same instrument approach (Zurich, Munich) also share exact coordinates, so the control region looked "spoofed". Requiring an altitude spread of 8,000 ft or more removed that (control: 2 of 18 days with a single 3-aircraft point, none at 5).
- 2025-06-13 shows no position cluster at all although accuracy is bad (59% of aircraft). So the two families disagree on purpose: accuracy-bad and position-clean is a jamming-like day.
- Jump aircraft that also show low accuracy: most, but 3 to 16 of the 10 to 24 jump aircraft on baseline days claimed good accuracy at the jump. Baseline jumps are common in Israel (108 to 338 per million pairs against 0 to 7 in the control), so a lone jump is weak evidence. A cluster is what carries meaning.

## Proposed indicator set
Three groups, kept apart in the data and in the wording.
1. **Accuracy indicators (existing, jamming-like):** share of aircraft with NIC below 7 or NACp below 8, one discounted. Add NIC 0 as a "lost" sub-count (it separated nothing extra, so display only).
2. **Position indicators (new, spoofing-like):** (a) fixed point: 5 or more aircraft reporting one exact position (5 decimals), at least 8,000 ft apart in altitude, in one day or a rolling window; (b) jump attractor: 5 or more aircraft whose jumps land in one 1 km bin; (c) lone jumps stay a count, never a flag. Thresholds are my choice from one sample: they must be frozen before the validation below, not tuned on it.
3. **Visibility indicators (new, for honesty):** share of hours a hex had 5 or more aircraft, and the lowest altitude reported there.
Dropped: MLAT share (Israel 0.0 to 1.7%, control about 1%, no separation) and altitude mismatch (not in the store).

## v2 "unusual for this area"
Definition: a cell-day is unusual when its percent of bad aircraft is at least `excess` points above that cell's own median on reference days; a cell with fewer than 3 reference days shows "no baseline" (never "usual"). Test: reference = the 7 non-disturbed September days (Kp below 5), each reference day judged against the other six. Script `evaluateV2.mjs`, output `C:\dev\data\gnss-v2-eval-2026-11-25.json`.

| Rule | Documented-day cells flagged | Reference-day cells flagged (leave one day out) |
|---|---|---|
| v1: 10% or more (today) | 77.5% (100 of 129) | 57.9% (353 of 610) |
| v2, +10 points | 50.4% (65 of 129) | 14.6% (89 of 610) |
| v2, +15 points | 43.4% (56 of 129), 95% CI 35 to 52 | 9.8% (60 of 610), CI 7.7 to 12.5 |
| v2, +30 points | 21.7% (28 of 129) | 3.9% (24 of 610) |

By day at +15: 16 Oct 43 of 62 cells, 25 Oct 13 of 67. I recommend +15 as the default, shown as a trade-off, not a tuned optimum. Limits that matter:
- The baseline is itself an interfered period (documented, pre-October 2023). v2 says "worse than the chronic level", and it **hides a chronic problem**. So the key shows both: the absolute violet and the "unusual" outline.
- The baseline is September 2023, the events are October 2023, and our one 2026 day has 13 of 62 cells with no baseline at all. A rolling baseline needs continuing ingestion (see steps).
- Cells of one day are not independent, so the intervals are optimistic.

## Label: jamming-like, spoofing-like, mixed, none
A label applies to an area and a time window (a hex-day for accuracy, a region-day for position clusters), never to one aircraft. Wording is fixed:
- **Spoofing-like indicators:** a fixed point or attractor of 5 or more aircraft. Confidence: medium at 5 to 9 aircraft, high at 10 or more on two or more separate hours. The marker text says "Reported-position cluster: N aircraft reported the same position. This shows where false positions point, not where a transmitter is."
- **Jamming-like indicators:** v1 or v2 flags and no position cluster. This is the weakest label: low accuracy also comes from old transponders and avionics faults (the Alps control shows 7 to 12% of aircraft on ordinary days) and from satellite geometry (not controlled).
- **Mixed:** both. Expected, because spoofing is often preceded by jamming (OPSGROUP, SKYbrary).
- **No indicators in the data we hold:** only with enough aircraft. Otherwise "not enough data", never "clear".
Honest limits to print: EASA says one can look like the other; a cluster can still be a feed artifact; the labels are not a diagnosis.

## Source localization: feasibility and recommendation
- ADS-B only: possible output is a **footprint** (the hexes where indicators appear), at best a coarse centre of mass that depends on aircraft altitude and receiver coverage. It is not a transmitter position.
- The attractor is **where fake positions point**, usually an airport, not where the emitter stands. Confusing the two would be a factual error.
- Real emitter location uses RF range-rate data from satellites (the two LEO papers). We do not have it.
- Hard rule: jammers are mostly operated by military units. A pin would approach "military unit position" even if the data were civil. **Recommendation: do not build it. Show footprints only, say why in the one-page write-up.**

## Receiver-coverage layer
Measured proxy (`coverageProxy.mjs`): on 7 baseline days, 166 hexes had any report; 28 had 5 or more aircraft in at least half the hours; 109 in under 10% of hours; 20 had any report at or below 1,000 ft; 127 had a lowest report above 5,000 ft. On 2026-11-20 only 85 hexes had any report.
Proposal: per hex, a visibility state from a trailing store ("seen in X% of hours; lowest report Y ft") shown in the key card as the coverage line plus a hover. The briefing says "this feed does not see below Y ft here" and the Go/No-Go GNSS tile never turns green on absent data. This proxy shows where reports arrive, not where receivers stand (receiver positions are unknown to us).

## Validation plan
1. Freeze thresholds (above) before any new test.
2. Build a labelled day list with a citation each: documented spoofing or jamming days (EASA weekly FIR list, OPSGROUP reports, NOTAMs) and comparison days. Today only two Israel days are documented (`events.json`); the five context days need a source before they count.
3. Fetch more days (a download, ask the owner first): about 10 documented and 10 comparison days across 2024 to 2026.
4. Report precision, recall and Wilson intervals at day and hex-day level, split by era; report false positives on the Alps control and on Jammertest (known null result).
5. Check the 2026-11-20 Amman cluster against the raw feed (second archive, or a different day) to rule out an artifact.
6. One-page write-up of limits (CLAUDE.md requires it).

## Open owner questions (recommended answer first)
1. Add the position indicators (fixed point, attractor) as a second family, drawn as a separate marker layer "Reported-position clusters"? **Yes.**
2. Show v2 "unusual for this area" next to the absolute level, default +15? **Yes, as a key-card switch, off by default; always label "compared with September 2023 until a rolling baseline exists".**
3. Build source localization? **No** (reasons above). Footprints only.
4. OK to download about 10 more labelled days for validation (adsb.lol history, ODbL, goes to `C:\dev\data`)? **Yes.**
5. Keep the labels as "spoofing-like", "jamming-like", "mixed" with the fixed disclaimers? **Yes.**

## Build steps after approval (test first, ponytail OFF for steps 1 to 3)
1. Pure functions in `src/layers/gnss/` for fixed points and attractors with tests (copy the logic and tests from `tools/gnss-research/lib/indicators.mjs`).
2. Ingestion keeps daily per-cell aggregates and the position-cluster summary, so a rolling baseline exists.
3. v2 classifier and the label function with the fixed wording.
4. Marker layer and key-card switches (ponytail ON for the UI), coverage line, 13 locales.
5. Briefing text for the three labels and the visibility line.
6. Validation run on the new days and the one-page write-up.
