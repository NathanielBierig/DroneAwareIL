> Research notes behind the limits in `src/briefing/profiles.js`. Collected 2026-11-22 by a research subagent from manufacturer pages read through a scraping service, not a browser. Figures are quoted, not verified by hand. The threshold note near the end is an inference, not a published number.

# Published civil drone limits by class (read 2026-11-22)

Civil models only. Figures are quoted from manufacturer pages. Knots = m/s x 1.944. "Not published" means not on the page I read, not that it does not exist. Pages were read through a scraping service (some cached 1-2 days), not a browser, so re-check before relying on a figure. No user manual PDFs for DJI were read (spec pages only), so GNSS-loss behaviour is mostly unverified.

## 1. FPV
| Model | Max wind | Op. temp | Ceiling | IP / rain | VLOS | GNSS dependence |
|---|---|---|---|---|---|---|
| DJI Avata 2 | "10.7 m/s (Level 5)" = 20.8 kt | "-10° to 40° C" | Max takeoff altitude "5000 m" (windless test) | not published | not published | GPS+Galileo+BeiDou; hover "±1.5 m (with GNSS positioning)" vs "±0.3 m (with vision positioning)". GNSS-loss behaviour not verified |
| DJI FPV (2021) | "Level 6" (m/s not stated on page read; Level 6 on the common wind scale is roughly 10.8-13.8 m/s, my inference) | "-10° to 40° C" | search snippet of the FAQ: "max service ceiling ... is 6,000 m" (not seen in full page) | not published | not published | not verified. "M mode: 39 m/s" is a manual mode with no stabilisation limits |
| 5-inch freestyle quads | no manufacturer rating | none | none | none | none | Usually no GNSS in acro mode. No published limits exist, so any threshold would be a guess |

## 2. Small quadcopter
| Model | Max wind | Op. temp | Ceiling | IP / rain | VLOS | GNSS |
|---|---|---|---|---|---|---|
| DJI Mavic 3 / 3 Cine | "12 m/s" = 23.3 kt | "-10° to 40° C" | "Max Service Ceiling Above Sea Level 6000 m" | not published | not published | GPS+Galileo+BeiDou; hover ±0.5 m GNSS, ±0.1 m vertical vision. Advanced RTH is in FAQ (15 m/s). Loss behaviour not verified |
| DJI Mini 4 Pro | "10.7 m/s" = 20.8 kt | "-10° to 40° C" | "Max Takeoff Altitude ... 4000 m" | not published | not published | GPS+Galileo+BeiDou |
| DJI Mini 3 Pro (extra, from search) | "10.7 m/s (Level 5)" | "-10° to 40° C" | "4000 m" (3000 m with Battery Plus) | not published | not published | GPS+Galileo+BeiDou |
| DJI Air 3 | "12 m/s" = 23.3 kt | "-10° to 40° C" | not seen | not published | not published | GPS+Galileo+BeiDou |

## 3. Larger multirotor
| Model | Max wind | Op. temp | Ceiling | IP / rain | VLOS | GNSS |
|---|---|---|---|---|---|---|
| DJI Matrice 350 RTK | "12 m/s" = 23.3 kt | "-20° to 50° C" | "5000 m" (2110s props, takeoff <= 7.4 kg); "7000 m" (2112 props, <= 7.2 kg) | "IP55", with note "not permanently effective" | not published | GPS+GLONASS+BeiDou+Galileo; hover ±1.5 m GNSS, ±0.1 m RTK. Loss behaviour not verified |
| DJI Matrice 30 series | "12 m/s" = 23.3 kt | "-20° to 50° C" | not seen | "IP55" | not published | GPS+Galileo+BeiDou (+GLONASS only with RTK module) |

## 4. Small fixed-wing
| Model | Max wind | Op. temp | Ceiling | IP / rain | VLOS | GNSS |
|---|---|---|---|---|---|---|
| eBee X (AgEagle/senseFly) | "Up to 46 km/h (12.8 m/s or 28.6 mph)" = 24.9 kt | "Service temperature -15° to 40°C *" (asterisk text not captured) | not seen | "Light rain resistance" | not published on datasheet (marketing mentions BVLOS use) | GPS+GLONASS, RTK/PPK optional. Loss behaviour not verified |
| WingtraOne GEN II (VTOL, now "previous generation") | "Max sustained wind: 12 m/s", "Max wind gusts: 18 m/s", "Max sustained wind on the ground: 8 m/s" = 23.3 / 35.0 / 15.6 kt | not captured | not captured | not captured | not captured | not captured |
| Parrot Disco (consumer, discontinued) | "wind over 12 meters per second or 43 km/h" is a do-not-fly line = 23.3 kt; also "Do not fly ... in rain, fog, snow" | "Operating range: 0°C-40°C" | "Maximum altitude: 2000m above sea level" | no rain flight | not captured | Return-to-start climbs to "50 meters", then circles. Link loss: circles 10 s, returns, circular landing after 5 min. GNSS-loss itself not captured |

## 5. Larger UAV (survey VTOL)
| Model | Max wind | Op. temp | Ceiling | IP / rain | VLOS | GNSS |
|---|---|---|---|---|---|---|
| Quantum Systems Trinity F90+ | cruise "Up to 12 m / s (23.3 kt)"; ground "up to 9 m/s (17.5 kt) 3000m MSL" (table row says 9 m/s at 2 m, 7 at 1500 m, 5 at 3000 m). Auto "COME HOME" if wind exceeds 12 m/s | "-12 °C bis 50 °C" | "Maximum Flight Altitude (MSL) 4500 m" | not captured | not captured | u-blox F9 GNSS with "Anti-jamming: Active CW detection" and "Anti-spoofing: Advanced anti-spoofing algorithms"; RTK. Loss behaviour not verified |

Caveat for Trinity: figures come from a copy of the manufacturer brochure hosted by a reseller (see URLs), not quantum-systems.com. The quantum-systems.com/trinity-pro page showed odd widget values ("Wind Tolerance 0 m/s") that are clearly placeholders. Treat as unverified against the official source. I did not research Vector.

## What this suggests for caution and no-go wind thresholds (my inference, not published)
- Published "max wind resistance" is a ceiling for survival and control, not a safe operating limit. Use a fraction of it.
- Rough clustering of published limits: Mini/FPV-class 10.7 m/s (20.8 kt), Mavic/Air/Matrice 12 m/s (23.3 kt), fixed-wing/VTOL 12 to 12.8 m/s cruise but only 8 to 9 m/s on the ground at launch and landing (15.6 to 17.5 kt).
- Suggested starting point to test: caution at about 60 percent and no-go at about 85 to 100 percent of the class minimum. For example Mini/FPV: caution 6 m/s (12 kt), no-go 10 m/s (19 kt). Mavic/Matrice: caution 7 m/s (14 kt), no-go 12 m/s (23 kt). VTOL/fixed-wing: use ground limit for launch/landing (about 8 m/s, 15.6 kt no-go), gusts matter (Wingtra gust limit 18 m/s).
- Use gusts, not mean wind, for small craft. Wind at 80 to 120 m is usually stronger than at 10 m, so compare against Open-Meteo 80/120 m wind.
- Temperature: consumer DJI -10 to 40 C; Matrice -20 to 50 C; eBee -15 to 40 C; Trinity -12 to 50 C; Disco 0 to 40 C. Israel summer heat can exceed 40 C ground temperature, so a heat caution is justified for consumer classes.
- Rain: only the Matrice line (IP55) and eBee ("light rain resistance") publish anything. Treat rain as no-go for consumer and FPV classes (Parrot says no rain; DJI pages show none).
- FPV freestyle (5-inch) has no published rating: either exclude it from the Go/No-Go claim or label it as "no manufacturer data, using Mini-class limits as a proxy".

## URLs and read dates (all read 2026-11-22)
- https://www.dji.com/avata-2/specs (cache dated 2026-11-21)
- https://www.dji.com/mavic-3/specs, redirects to https://www.dji.com/support/product/mavic-3 (cache 2026-11-21)
- https://www.dji.com/mini-4-pro/specs (cache 2026-11-20)
- https://www.dji.com/air-3/specs (cache 2026-11-20)
- https://www.dji.com/mobile/support/product/dji-fpv (FPV; "Level 6" and ceiling snippet via search)
- https://www.dji.com/mobile/support/product/mini-3-pro
- https://enterprise.dji.com/matrice-350-rtk/specs (page says guaranteed updates until 2025/12/31)
- https://enterprise.dji.com/matrice-30/specs
- https://eaglenxt.com/wp-content/uploads/2022/06/AgEagle-eBee-X-EN-2022-2.pdf (2022 datasheet, may be outdated)
- https://wingtra.com/wingtraone-gen-ii-drone/ (only the headline wind figures captured)
- https://www.parrot.com/assets/s3fs-public/2021-09/disco-fpv_user-guide_uk.pdf
- https://sites.orbital.co.ke/drones/Trinity-F90-Brochure.pdf (reseller copy of the Quantum Systems brochure; unofficial host)
- https://quantum-systems.com/trinity-pro/ (placeholder widget values, not used)

## Not verified or not found
- DJI user manuals and any GNSS-loss or ATTI mode behaviour (not read; DJI spec pages do not state it).
- Level 5 and Level 6 in m/s for DJI FPV (only Avata 2 and Mini pages give 10.7 m/s for Level 5).
- IP rating for all consumer DJI models (not on spec pages).
- WingtraOne temperature, ceiling, rain, GNSS; Parrot Disco VLOS statement; eBee X ceiling and the "*" footnote; Quantum Vector.
- VLOS: no manufacturer page read carried a VLOS requirement. That comes from aviation rules, not specs.
