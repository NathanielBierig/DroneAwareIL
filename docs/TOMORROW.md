# To do next (written 2026-12-02, late)

## 1. Emails, first thing (all of them)
Nothing is sent without the owner.
1. **Civil Aviation Authority:** required before anything public (`PUBLIC-RELEASE-CHECKLIST.md` item 1). A private, access-controlled host may come first.
2. **Mapa GISrael:** their notice on copying the AIP is still unanswered (item 2).
3. **Israeli Military Censor (question to ask, or a lawyer):** may a private or public map show military aircraft positions that they broadcast themselves? Needed before any change to the military rule.
4. **Data terms, if going public:** OpenSky (a live product may need written agreement) and the adsb.lol licence question (ODbL or CC0). OpenAIP is non-commercial only.

## 2. Military rule (decide together, CLAUDE.md not changed yet)
Draft: "Military-related information may be shown only if an official body published it for the public, its licence allows our use, and it is not live and does not track forces. Show source and date."
- Agreed by owner: restriction areas, aviation notices, official advisories, published ceasefire lines.
- Out: strikes, bases or anything not public knowledge.
- Open: owner asks for military aircraft that appear on public flight trackers. Claude advises against showing them live; legality not established.

## 3. Usability (owner feedback, not yet reproduced)
- Clicking some red areas shows no zone info (unlike the orange/unconfirmed ones).
- Clicking some purple (GNSS) hexes does nothing; purple areas give no explanation.
- Clicking outside the covered map gives mixed results.
- Results are not clear enough to a first-time user.
- Add a "?" help button and a links toggle.
- UX and accessibility review (an agent can do a first pass; real people are better).

## 4. Way of working
The owner wants to follow the code: before each change say what and why, show the key diff, then continue.

## 5. Also open
Polish roadmap: military-not-shown notice, US-only rain radar, zone floors against planned altitude, loading speed, missing towns, next cleanup batch, 20 known test failures.

## Handoff: where things stand (end of 2026-12-02)
**Done today:** removed promo screenshots, the shipwrecks layer and the news layer; Gaza shows from AIP area LLP19 only; zone card explains the zone, its shorthand and its source; a map click opens a collapsed side panel; side panel says "Military aircraft are not shown".

**Checks:** full tests had 20 failures, same files as the 2026-11-29 runs (last full run before the notice; its own sidebar test passes). Build passed on that run. `check:boundaries` and `format:check` were already failing.

**Military aircraft:** owner asked whether to show US military aircraft while keeping Israeli ones hidden (they say many already fly overhead in public view; not checked). Claude advises against; legality not established; add to the censor question. Not decided. Nothing built.

**Seen, not fixed:** in a narrow window the map credits draw over the side panel's heading. Starting narrow also leaves the panel collapsed after widening. Two 502 errors in the browser console on load, cause not checked.

**Still deferred from cleanup:** military names file and military tools (remove with the military trio).

**Start tomorrow:** `npm run dev`, section 1 (emails), then reproduce the click problems.
