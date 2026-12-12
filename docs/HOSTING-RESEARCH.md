# Free hosting research (issue 12)

Checked 2026-12-10 against each host's own pages. Nothing was signed up for or deployed.

## What the site needs

1. Run the server. The app is the Vite server with the API proxies as middleware (see `Dockerfile`), so it needs a host that runs a long-lived Node container, not static or serverless hosting.
2. Stay awake for 24 hours so GNSS history fills.
3. Keep that history on disk, so a restart does not empty it.
4. A password in front of the whole site.
5. Switched on only when needed, at no cost.

Private, password-protected hosting is allowed. Nothing goes to outsiders before the CAA email and its answer (`docs/PUBLIC-RELEASE-CHECKLIST.md`).

## Options

| Host | Free resources | Sleeps? | Disk that survives restart | Card | Fit |
| --- | --- | --- | --- | --- | --- |
| [Railway Free plan](https://docs.railway.com/pricing/free-plan) | $5 usage a month, 0.5 GB RAM, 1 vCPU, 0.5 GB volume ([plans](https://docs.railway.com/reference/pricing/plans)) | After 5 to 10 min with no **outbound** traffic. A service that keeps sending traffic stays awake | Yes, 0.5 GB volume | Not required | **Best fit** |
| [Fly.io Free plan](https://docs.fly.io/about/free-trial) | $5 usage a month with a card; without a card $1 once, expiring after 7 days, and machines stop after 5 min | No, if you keep the machine running | Yes, volumes up to 5 GB, $0.15/GB-month ([pricing](https://docs.fly.io/about/pricing)) | Needed for the $5 (the pricing page says all orgs need one) | Good, if a card is fine |
| [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) | Arm VM, 2 OCPU and 12 GB total; 200 GB block storage | No, but idle instances (under 20% CPU, network and memory over 7 days) may be reclaimed | Yes | Unverified (FAQ page refused the fetch) | Strongest machine, but a whole VM to run yourself |
| [Google Cloud free tier](https://docs.cloud.google.com/free/docs/free-cloud-features) | One e2-micro VM in a US region, 30 GB disk; Cloud Run scales to zero | VM no; Cloud Run yes | VM yes; Cloud Run no | Billing account needed; the trial asks for a card | Weak: card, US only, small VM (RAM not stated on the page) |
| [Render Free](https://render.com/docs/free) | 0.1 CPU, 512 MB, 750 hours a month | After 15 min with no **inbound** traffic; may restart at any time | No: free services cannot attach a disk | Not stated as required | Poor |
| [Koyeb Free](https://www.koyeb.com/docs/reference/instances) | 0.1 vCPU, 512 MB, Frankfurt or Washington only | After 1 hour with no traffic, cannot be turned off ([scale to zero](https://www.koyeb.com/docs/run-and-scale/scale-to-zero)) | No: free instances cannot use volumes | Not stated | Poor |
| [Hugging Face Spaces](https://huggingface.co/docs/hub/spaces-overview) | CPU Basic 2 vCPU, 16 GB | Yes, when unused | No, disk is lost on restart ([storage](https://huggingface.co/docs/hub/spaces-storage)) | n/a | Out: Docker Spaces need a paid PRO plan |
| [GitHub Codespaces](https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-codespaces/about-billing-for-github-codespaces) | 120 core-hours and 15 GB-month a month | Idle timeout at most 240 min, and a hard 12-hour lifetime ([timeout](https://docs.github.com/en/codespaces/setting-your-user-preferences/setting-your-timeout-period-for-github-codespaces)) | Yes, while the codespace exists | No | Out for 24 hours (see below) |

**Codespaces** is the current hosting choice in `docs/DECISIONS.md` (2026-11-22). It cannot do this job: a codespace ends after 12 hours whatever the settings, and a [forwarded port](https://docs.github.com/en/codespaces/developing-in-a-codespace/forwarding-ports-in-your-codespace) is either private (only you) or public (anyone with the URL), with no password in between. It is still fine for the owner's own use. Changing the decision is the owner's call.

## Recommendation

**Railway Free plan.** It is the only option checked that needs no card, keeps a volume, and does not sleep on a timer: sleep comes from no outgoing traffic, and the GNSS poller the site needs anyway is outgoing traffic every minute. Switching on and off is starting and stopping the service.

Cost: at $10 per GB of RAM a month ([plans](https://docs.railway.com/reference/pricing/plans)), 0.5 GB of RAM alone uses the $5 in a month. That suits switching it on for a few days, not always-on. When the $5 runs out, services stop until the next month; volumes are kept and no bill arrives.

Fallback: Fly.io, if the owner is willing to add a card.

## Alternative: GitHub only (no new account)

Checked 2026-12-11. GitHub Actions collects, and Codespaces shows the site.

- **Collect every minute, not hourly.** Each read is a snapshot of the planes in the air at that moment, so hourly reads give 24 snapshots a day instead of about 1,440, and most hexes would show "not enough planes".
- **A job can run up to 6 hours** ([limits](https://docs.github.com/en/actions/reference/limits)), so four 6-hour jobs polling every minute cover a day: about 1,440 minutes.
- **Free allowance:** $12 of Actions a month on private repos, Linux at $0.006 a minute ([billing](https://docs.github.com/en/billing/managing-billing-for-github-actions/about-billing-for-github-actions)), so about 2,000 minutes (our arithmetic; the page gives no minute count). That is one collection day a month. Without a card, use is blocked, not billed.
- **Store per-hex summaries only**, never aircraft ids.
- **Show with Codespaces**, which loads the saved history. Others need a public port, so the app's own password is the only lock. A codespace lasts 12 hours at most.
- **Weak points:** scheduled runs can be delayed or dropped under load, so the day can have holes; more glue to build (the job, saving, loading on start); one day a month only.

Pick GitHub if one presentation day a month is enough; pick Railway to switch on for several days with less glue.

## Gaps (work still to do before it can run)

1. **Memory: does NOT fit 0.5 GB as the Dockerfile runs it (issue 25, measured 2026-12-13).** Docker's engine would not start on the owner's PC, so the container's own start command (`node scripts/docker-start.mjs`) was run directly on Windows with `GEV_HOSTED=1`, a test password, the poller on and the history file on, for 16 minutes, sampled every 15 s (Windows working set of node plus its esbuild child).
   - Idle with the poller only: about 240 to 315 MB.
   - Peak: **about 1,020 MB (node alone), 1,060 MB with esbuild**, when one browser first opened the map: the start path is the Vite dev server, which compiles the app on demand.
   - Settled after the page load: about 440 to 515 MB, still at the 0.5 GB line.
   - So on Railway's 0.5 GB the first visit would likely run out of memory. Windows working set is not the same as Linux container memory, so treat these as estimates; a `docker stats` run under `--memory 512m` is still to do.
   - **Gap: the Dockerfile does not serve the built site.** `scripts/docker-start.mjs` calls Vite's `createServer` (dev mode); nothing runs `vite build` or `vite preview`. A hosted start that builds once and serves `vite preview` (password and providers both attach in preview) should use far less memory; not measured yet (the build itself works: `vite build` took 37 s).
2. **Server-side poller: done (issue 25).** In hosted mode the server reads adsb.lol at lat 31, lon 35 (the home view) every 65 s through the same cached, rate-limited path as the browser, so the 24-hour store and history file fill with no browser open and the outgoing traffic keeps Railway awake. `GEV_GNSS_POLLER=off` stops it; it is off locally unless set to `on`. A failed read is logged once and retried every minute (seen in the run: the first read timed out, the next succeeded). During a long upstream 429 cooldown there is no outgoing traffic, so Railway could still put the service to sleep.
3. **History is not saved to disk.** It must be written to the volume and read back on start.
4. **No password.** None of these hosts puts a password on a container. A basic-auth step in the server is needed.
5. **Trusted address for Provider Settings.** `scripts/docker-start.mjs` trusts the container's gateway address, so on a host behind a proxy every visitor could look trusted and reach the key settings. Set `GEV_KEY_SETUP_TRUSTED_PEERS=none` on any host, or use a separate hosted entry point (the release checklist already asks for one).
6. **New Railway accounts start on a 30-day trial**, where unverified accounts have restricted outbound network. That would block adsb.lol and Open-Meteo until the account is verified ([free plan](https://docs.railway.com/pricing/free-plan)).
7. **Not read:** Railway's fair-use page, Oracle's card rule, Koyeb's card rule and whether its disk is lost on restart, the e2-micro RAM, and adsb.lol's live API terms for polling from a cloud address.

## Wind source terms (Open-Meteo)

From the [terms](https://open-meteo.com/en/terms): the free API is for non-commercial use only, under 10,000 calls a day, with CC BY 4.0 attribution. Private sites without subscriptions or ads count as non-commercial; "commercial products or promotional activities" count as commercial.

- **Unresolved:** the terms say nothing about portfolios or showing work. Showing the site to recruiters could be read as promotional. Ask Open-Meteo, or pay, before going public.
- **Risk:** the terms warn that shared host addresses may be rate-limited sooner. The site makes about 3,800 weighted calls a day (`docs/sources.md`).
- **Paid tiers:** the [pricing page](https://open-meteo.com/en/pricing) lists Standard (1M calls a month) and up, which include a commercial licence, but showed no prices.
