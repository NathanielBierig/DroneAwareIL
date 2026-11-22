# Source registry

Verified = confirmed by us on the date shown. Anything "no" must not ship until verified.

| Name | URL | Terms | Limit | Checked | Verified |
|---|---|---|---|---|---|
| adsb.lol history (globe_history_YYYY) | https://github.com/adsblol/globe_history_2023 (also 2024, 2025, 2026) | Tar ships `LICENSE-cc0.txt`; CLAUDE.md says ODbL. Reconcile before publishing derived data. | GitHub release download, one tar per day (about 1.8 GB). Coverage starts 2023-03-10. | 2026-11-22 | Partly: file exists and downloads; terms to reconcile |
| adsb.lol live API | https://api.adsb.lol/v2/ | ODbL 1.0 per upstream DATA_SOURCES.md | Upstream proxy caches 60 s | 2026-11-22 | No (not re-verified by us) |
| OPSGROUP spoofing updates | https://ops.group/blog/gps-spoofing-update-08nov2023/ | Public blog; full crew reports may be members-only | n/a | 2026-11-22 | Partly: public summary read, full reports unverified |
| AIN article on 2023 spoofing | https://ainonline.com/aviation-news/air-transport/2023-11-08/gps-spoofing-incidents-increase-middle-east | Press, cite only | n/a | 2026-11-22 | Yes (read) |
| Stanford/ION Denver 2022 paper | https://web.stanford.edu/group/scpnt/gpslab/pubs/papers/Liu_ION_ITM_2022_ADSB.pdf | Paper, cite only | n/a | 2026-11-22 | Yes (found); ADS-B data for it not in free archive |
| Incheon NOTAM paper (RKRR Z1401/25) | https://arxiv.org/pdf/2607.09700 | arXiv | n/a | 2026-11-22 | No (date and data coverage unconfirmed) |
| OpenSky | https://opensky-network.org | OAuth2 (basic auth retired Mar 2026) per CLAUDE.md | re-verify | not checked | No |
| airplanes.live | https://airplanes.live | free tier about 1 req/s per CLAUDE.md | re-verify | not checked | No |
| Open-Meteo forecast API | https://open-meteo.com/en/terms | Free tier is non-commercial only, CC BY 4.0 (attribution required). Private or non-profit apps with no ads or subscriptions qualify; "commercial products or promotional activities" do not, so keep this project private and unmonetised. Model output: a forecast, never an observation. Terms read in full. | Under 10,000 calls per day, 5,000 per hour, 600 per minute, 300,000 per month; limits are per IP and application. | 2026-11-22 | Yes (terms read on the page) |
| AviationWeather.gov | https://aviationweather.gov | no key per CLAUDE.md | re-verify | not checked | No |
| CAAI / ICD no-fly data | n/a | export access and terms unknown | n/a | not checked | No |
| ACLED | https://acleddata.com | registration required, scraping prohibited per CLAUDE.md | n/a | not used | No |
| GFZ Kp index API | https://kp.gfz.de/app/json/ (redirected from kp.gfz-potsdam.de) | CC BY 4.0; credit "GFZ German Research Centre for Geosciences" (Matzka et al., 2021) | not stated; fetched once for 2023-09-01 to 2023-10-31 and committed as `tools/gnss-research/data/kp-2023-09-10.json` | 2026-11-22 | Yes (licence read on https://kp.gfz.de/en/) |
| ESA Jammertest 2023 | https://www.esa.int/ESA_Multimedia/Images/2023/10/Jammertest_2023 | ESA web page, cite only | n/a | 2026-11-22 | Partly: dates 18 to 22 Sep 2023 from search results of ESA and Norwegian Space Agency material; NOTAM not confirmed |
| AviationWeather.gov Data API (METAR) | https://aviationweather.gov/api/data/metar | US government data, no key. No explicit licence text read; treated as public US government data (unverified). Observations only, not for flight decisions. | 100 requests per minute for all clients; custom User-Agent requested; CORS not allowed; up to 30 days of history | 2026-11-22 | Yes for availability and limits (live call returned METARs for LLBG); licence wording not read |
| AviationWeather.gov Data API (TAF) | https://aviationweather.gov/api/data/taf | Same US government API and terms as the METAR row. A TAF is a forecast, labelled as one. | 100 requests per minute for all clients, at most 400 entries per query, 204 means no data, custom User-Agent requested, CORS not allowed; `tafs.cache.xml.gz` cache file also offered. | 2026-11-22 | Yes (docs read and endpoint called once: 9 of 11 civil stations had a current TAF; LLET and LLMZ had none, which is no data) |
