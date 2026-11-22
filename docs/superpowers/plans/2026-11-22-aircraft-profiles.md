# Aircraft profiles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (run inline). Steps use checkbox syntax.

**Goal:** Class-aware Go/No-Go briefing with a wind-limits gauge, HUD styling, and a Codespaces config, pushed to the private fork.

**Architecture:** A frozen data module of five profiles feeds the existing pure engine through an optional `aircraft` id. The engine also returns gauge data. The renderer draws the summary, gauges and a class matrix. The page adds a chip radio group. A devcontainer starts the dev server for Codespaces.

**Tech Stack:** Vanilla JS modules, node:test, Vite 6, GitHub Codespaces.

**Spec:** docs/superpowers/specs/2026-11-22-aircraft-profiles-design.md

## Global Constraints
- Node `>=24.14.0 <25 || >=26 <27`. No new dependencies, fonts or images. No em dashes in copy.
- No `aircraft` id means the legacy rules (wind 12/20, gust 15/22, GNSS high is NO-GO), so existing tests stay green.
- Forecast reasons stay capped at CAUTION. Missing data is `no-data`, never zero or clear.
- Allowed hosts: never a wildcard (build/allowedHosts.js policy).

## Review Focus
- Unknown or missing class id falls back to legacy rules, never throws.
- FPV with high interference is CAUTION, not NO-GO; the others are NO-GO.
- Gauge with missing wind shows "no data" and no marker, never a marker at 0.
- Wind above the scale maximum clamps the marker and still prints the real number.
- Class chips are keyboard reachable and announce the selected class.

### Task 1: Profiles data (`src/briefing/profiles.js`, `profiles.test.mjs`)
**Produces:** `AIRCRAFT_PROFILES` (frozen array of `{id, name, windCautionKt, windNoGoKt, gustCautionKt, gustNoGoKt, gnssHigh, gnssNote}` where `gnssHigh` is `'no-go'` or `'caution'`), `DEFAULT_AIRCRAFT_ID = 'small-quad'`, `profileById(id)` returning a profile or null.
- [ ] Tests: five ids in order (fpv, small-quad, large-multirotor, small-fixed-wing, large-uav); caution below no-go for wind and gusts; FPV is `'caution'`, the others `'no-go'`; unknown id is null; array and entries frozen.
- [ ] Implement with the spec table. Commit.

### Task 2: Engine (`src/briefing/engine.js`, `engine.test.mjs`)
**Consumes:** `profileById`. **Produces:** `assessBriefing({..., aircraft})` result gains `aircraft` (`{id, name, limits, gnssHigh, gnssNote}` or null) and `gauge` (`{wind: G, gust: G}` where `G = {nowKt, forecastMaxKt, cautionKt, noGoKt}`, kt values number or null).
- [ ] Tests: small-quad wind 15 kt is CAUTION and 21 is NO-GO; FPV wind 18 is NO-GO; gust limits per class; FPV high GNSS gives a caution reason and CAUTION verdict; small-quad high GNSS gives NO-GO; no aircraft keeps legacy results; reason text names the class; gauge values come from weather and outlook; gauge nowKt is null when wind is missing; forecast still capped at CAUTION with class limits.
- [ ] Implement: thread limits into the weather and outlook reasons, GNSS severity from the profile, build the gauge. Commit.

### Task 3: Renderer (`src/briefing/render.js`, `render.test.mjs`)
**Produces:** `renderBriefing` output gains an aircraft summary, two gauges (tick scale 0 to 30 kt, caution and no-go zones with a hatch for no-go, observed and forecast markers with text labels), a class matrix in the rules table, and a caveat line.
- [ ] Tests: class name and limits printed as text; markers carry text labels and a FORECAST label; marker clamps above 30 kt but prints the real number; missing wind prints "no data" and draws no marker; a briefing with no aircraft renders as before; caveat text present; strings escaped.
- [ ] Implement in plain HTML and CSS. Commit.

### Task 4: Page and selector (`briefing.html`, `src/briefing/page.js`, `page.test.mjs`)
- [ ] Tests: `briefPlace` accepts `aircraft` and the output names the class; the chips markup is a `role="radiogroup"` with five labelled radios and the default checked; an unknown value falls back to the default.
- [ ] Implement chips under the form and read the checked value on submit. Commit.

### Task 5: HUD styling (`src/briefing/briefing.css`)
- [ ] Add frame corners, hairline cyan chrome, tick scale, reticle mark, hatch for no-go, light-theme variants, 560 px stacking, focus rings, reduced motion. Check by eye in the browser; run all briefing tests. Commit.

### Task 6: Codespaces (`.devcontainer/devcontainer.json`, `src/briefing/devcontainer.test.mjs`)
- [ ] Tests: config parses; node 24 image; forwards port 4173 as private; the start command sets HOST, PORT and an exact `GEV_ALLOWED_HOSTS` from codespace variables, with no wildcard.
- [ ] Implement; verify locally that a Host header outside the list is rejected and the exact host is accepted. Commit.

### Task 7: Docs, snapshots, push
- [ ] Add the manufacturer-rating rows to docs/sources.md, DECISIONS entries, BRIEFING.md and README updates, STATUS.md. Regenerate demo snapshots. Run briefing, smoke and full tests. Push to origin and verify `origin/main` equals HEAD. Report the Codespaces link.
