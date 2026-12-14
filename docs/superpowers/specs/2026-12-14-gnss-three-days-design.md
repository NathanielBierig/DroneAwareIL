# GNSS hexes on a quiet, a spotty and a heavy day

From the UX review of 2026-12-13 (owner approved). Goal: the purple layer is
visible without covering the map, on all three kinds of day.

## The three days

| Day | What the map should say | How |
| --- | --- | --- |
| Quiet (live, no flagged hexes) | The layer is working; nothing seen. Not "clear". | Grey outlines fade to 45 %. A one-line note says no indicators seen in the last 3 h, "Not a clearance." |
| Spotty (a few flagged hexes) | These few places stand out. | Solid violet fill at 38 % with a 2 px violet edge. With 1 or 2 flagged hexes the note gives the count. |
| Heavy (13 Jun 2025, spoofing days) | Widespread, and the map stays readable. | Same 38 % fill, so place names and red/orange zones show through. Dots are sparser and paler. |

## Rules that stay

- Aircraft seen (45 %) draws stronger than too thin (30 %), which draws
  stronger than no data (15 %). Thin or empty must never look better backed.
- Coverage counts stay in the key. Wording stays "interference indicators".
- Violet is used by nothing else; dots and solid still differ without colour.

## Not done

Place names stay under the hexes: they are drawn into the base map tiles, so
moving them above needs a separate label layer. The lower fill covers most of
the problem.
