# Ground receivers beside the hexes (prototype, 2026-12-29)

The hexes come from aircraft, so they are empty where few aircraft are heard:
most of the south, the Dead Sea and often Haifa. Three fixed receivers stand in
those gaps and publish a file a day. This prototype shows each as one marker.
Design draft: `ticket/station-check`, 2026-12-25.

## Method

- GPS L1 signal strength (C/N0) of every satellite above 15 degrees, every 30 s,
  against that receiver's own median for the same height in the sky.
- A reading is weak when the median satellite is 2 dB or more under normal, or
  half of the satellites that should be heard are missing.
- An hour is weak from 5 minutes of weak readings. Under 30 minutes of readings
  is no data. A new receiver or antenna is no data until its normal is learned.
- Code: `src/sources/groundReceivers/`; rebuild with
  `tools/gnss-research/ground-receivers.mjs`. The unpacker gives exactly the
  values of the official Hatanaka tool on three whole files.

## Result, 14 Nov to 28 Dec 2026

| Station                                  | Weak hours | Hours with data |
| ---------------------------------------- | ---------- | --------------- |
| Nicosia, Zimmerwald, Wettzell (controls) | 0          | 3,185           |
| Haifa                                    | 73         | 830             |
| Mitzpe Ramon                             | 33         | 756             |
| Metzoke Dragot                           | 39         | 1,070           |

- **Haifa and Mitzpe Ramon, about 240 km apart, went weak together**: 26 shared
  hours, about 3 expected by chance. They fall on four days
  (28, 29 and 30 Nov, 10 Dec), so this is a few shared episodes, not 26 separate
  coincidences.
- **Not a dead receiver, not rain**: in the hours when Haifa lost GPS L1 it still
  tracked other satellites on other frequencies.
- **13 Jun 2025**: both went weak in the same hour, 04:00 UTC, and stayed so most
  of the day. The hexes show many indicators that day.
- **16 Oct 2023** (crew report of spoofing near Tel Aviv): Haifa weak in 23 of 24
  hours; Mitzpe Ramon in 1 of 22, Metzoke Dragot in none.
- **18 Sep 2023** (a "quiet" comparison day): Haifa weak in 10 hours, from 15:00.

## Limits

- The 2 dB limit was chosen after seeing these days, controls and Israel alike.
  The draft design asked for it to be fixed first, on control days only. So this
  is exploratory, not a validation.
- The hexes and the receivers were compared by eye, not hour by hour.
- One antenna near the ground. It says nothing about places over the horizon,
  and an aircraft at 10 km hears sources it cannot.
- False GPS signals can leave the strength normal: "usual" is not a clearance.
- Metzoke Dragot has short single-hour drops, 39 in all, almost none at the same
  time as another station. The cause is unknown; something local is possible.
- Never live: a file covers a finished UTC day and arrives hours later. Haifa has
  sent none since 18 Dec 2026.
