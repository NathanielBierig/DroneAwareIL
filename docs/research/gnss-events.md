# GNSS events: grouping a day's indicators (issue 50)

`src/layers/gnss/events.js` groups a day's small-hex interference indicators into
events: hours close together in time (one quiet hour allowed) whose flagged
patches are within two hex steps of each other. Patches under 6 touching hexes
are dropped (two degraded aircraft on one airway already paint a trail of 4 to 7
hexes, because each aircraft counts in every hex within 20 km). An event needs
one hour with 25+ flagged hexes and 25%+ of that hour's reporting hexes, and runs
on through hours with 15+ and 20%+. Hours with fewer than 10 readable hexes are
skipped, as on the replay strip. These are interference indicators, not a
diagnosis; no event found is not the same as clear.

## Recorded days (tuned 2026-12-15, hours UTC)

| Day | Known | Events found |
|---|---|---|
| 16 Oct 2023 | FIR-level crew report of spoofing near Tel Aviv, no time | 3: 21:00 (60 hexes, Sinai, about 90 km from Eilat), 04:00 (26 hexes, near Nablus, takes in the Tel Aviv area), 18:00 (25 hexes, near Eilat) |
| 20 Nov 2026 | nothing on record | 0 |
| 13 Jun 2025 | nothing on record; many unexplained indicators | 3: 05:00 to 11:00 (78 hexes), 17:00 to 23:00 (54), 13:00 to 14:00 (51), all in north Sinai |
| 18 Sep 2023 (held out) | nothing on record | 3: 17:00 (55), 05:00 (34), 02:00 (28), all near Tel Aviv |

Matches what is known only loosely. 16 Oct has one event touching the Tel Aviv
area, as the report says, but its biggest event is in Sinai. 20 Nov has none.
But the held-out quiet day 18 Sep 2023 gives three events near Tel Aviv, so the
grouping does not tell a reported day from a quiet one: the region reads high on
quiet days too (see the index note). The thresholds were picked for a short,
readable list, biggest first, with single-aircraft trails dropped.

Limits: four days, two with no ground truth, give no meaningful precision or
recall. The crew report has no hour, so no event time can be checked. The test
`events.test.mjs` locks these counts so a threshold change shows up.

Live: the server's `/api/gnss-integrity/last24` returns the last 24 held
hours (rebuilt from the saved small-hex history after a restart), so the "Last 24 h" list uses the same code. Hours there
are Israel time; recorded days are UTC, as on their slider.
