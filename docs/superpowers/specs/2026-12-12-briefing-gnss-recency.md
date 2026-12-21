# Briefing GNSS reads the map's recency (issue 17)

Status: approved by the owner 2026-12-12, option B (recent flag is Caution).

Update (issue 23): the server now sends `recentLevel` per hex, the worst level of the hours flagged in the last 3 hours. A recent flag in a high hour follows the profile's `gnssHigh` (NO-GO, or CAUTION for classes that fly without GNSS); a medium hour, or an answer without the field, stays CAUTION.

Update (issue 56, 2026-12-21): `recentLevel` is gone. It scored one hour with the 2%/10% bands, so 2 low-accuracy aircraft out of 8 in one hour read "high" and gave NO-GO while the map drew that hex as "share up to 10%". Now the brief and the map use ONE level: the 24 h share (one aircraft discounted), up to 10% low, over 10 to 20% medium, over 20% high (`gnssShare` in `src/layers/gnss/records.js`). It counts as current only when the hex was flagged in the last 3 hours (drawn solid). GNSS NO-GO needs high on that share AND a flag in the last 3 hours (CAUTION for classes that fly without GNSS); recent medium or low is CAUTION. The "flagged" gate is unchanged: an hour where at least 2% of aircraft (one discounted) reported low accuracy; that needs at least 2 such aircraft, and more in a busy hour. Test: `src/data/gnssBriefMatchesMap.test.mjs`.

## The problem

Since ticket 10, the live map colours a GNSS hex by how recently it was
flagged. A flagged hour is one hour whose own tally was medium or high. The
Conditions briefing still reads the same hex by its 24-hour totals, so the two
can disagree in both directions:

- Map solid purple, briefing "Low". Example: 200 aircraft, 3 degraded,
  flagged 1 hour ago. Over the whole day that is only 1.5%.
- Map plain slate (no hour flagged), briefing "Medium". This happens when many
  quiet hours add up.

The briefing shows GNSS in three places, and today they use three different
bases:

1. The reason and the verdict (`engine.js`, `gnssReasons`): 24 h level.
2. The condition tile (`levels.js`): 24 h level and percent.
3. The "GNSS interference indicators" line (`gnssLine.js`): 24 h percent
   against a different threshold.

## The rule

The briefing gets one GNSS state per spot. It is worked out by the map's own
function (`recencyKind` in `src/layers/gnss/look.js`), with the same 3-hour
threshold (`GNSS_RECENT_MS`) and the same 5-aircraft coverage rule. All three
places read that one state. Ages are used as the server sent them, which is how
the map dates them when an answer arrives. The 24-hour totals stay as
evidence text only, labelled "over 24 hours".

| Map look | Briefing wording (short form) | Severity |
|---|---|---|
| Solid purple (flagged within 3 h) | Flagged N h ago. Does not show the cause. | see the question below |
| Stripes (flagged earlier, no aircraft since) | Flagged N h ago, no aircraft since, so we cannot tell if it stopped. Not the same as clear. | Caution |
| Faint purple outline (flagged earlier, newer reports fine) | Flagged N h ago; aircraft since then reported normal accuracy. | OK, wording kept |
| Slate outline (no hour flagged in 24 h) | Low, as today. | OK |
| Not drawn, too few aircraft | Fewer than 5 aircraft, too few to call clear. | Caution |
| Not drawn, no aircraft | No data is not the same as clear. | No data |

Missing or thin data is never worded as clear:

- Feed down, or no cell at the spot: unchanged "no data" reason.
- The answer has no `flaggedAgoMs` field at all (older server, replay): the
  recency is unknown, never "never flagged". The briefing falls back to
  today's 24-hour rules and says "recency unknown".
- Thin and stripes cases are Caution, as in the table.

What this changes for the verdict: a hex is never Go on the briefing while it
draws solid purple or stripes on the map. A hex that only looked medium after
summing quiet hours (slate on the map) moves from Caution to OK.

## The one question: what does "flagged in the last 3 hours" mean for the verdict?

The server sends when a hex was last flagged, but not whether that flagged
hour was medium or high. So recency alone cannot tell high from medium.

- **Option A: treat it like today's "high".** The aircraft profile decides:
  No-go for most profiles, Caution for profiles that can fly without GNSS.
  Keeps a GNSS No-go, but a medium hour can now stop a flight.
- **Option B: treat it as Caution.** Honest about what the data says, but the
  briefing loses its GNSS No-go until the server also sends the flagged hour's
  level.

**Recommendation: B.** The page is awareness, not advice, and claiming "high"
from data that may only be medium overstates it. A small follow-up ticket can
add the flagged hour's level to the server answer, which would bring No-go
back where it is earned.

## Out of scope

- `labelAt` (hex click card) has the same 24-hour basis, but nothing calls it.
- Server change to send the flagged hour's level (follow-up).
