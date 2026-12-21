# Password-protected site: switching on and off (issue 14)

The site is private. Anyone who opens it must type the password first, for the pages and for every data request. Public mode (below, issue 60) can open it to everyone on purpose. Nothing outsiders can open goes up before the CAA email is answered (`docs/PUBLIC-RELEASE-CHECKLIST.md`). The password stays on until then.

How it works: `server/standalone/site-password.js` puts a browser password prompt (HTTP Basic auth) in front of everything the server answers. Any user name works; only the password counts. In hosted mode the server will not start without a password. Hosted mode is on with `GEV_HOSTED=1`, and also on by itself on Railway (it sees Railway's own `RAILWAY_PROJECT_ID`, `RAILWAY_ENVIRONMENT_ID` or `RAILWAY_SERVICE_ID`), so forgetting the flag there still fails closed.

## Settings (on the host, never in the repo)

| Setting                       | Value                                                         | Why                                                                                                                                                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GEV_HOSTED`                  | `1`                                                           | Hosted mode: no password, no start                                                                                                                                                                                                                        |
| `GEV_SITE_PASSWORD`           | a long random password, 12 characters or more (20+ is better) | The lock. Keep it in your password manager only                                                                                                                                                                                                           |
| `GEV_GUEST_TOKEN`             | optional: a long random token, 24 characters or more          | Turns on the guest link (below). Unset means off                                                                                                                                                                                                          |
| `GEV_PUBLIC`                  | leave unset; `1` only to open the site to everyone (below)    | Public mode: no password at all. Without it, no password still means no start                                                                                                                                                                             |
| `GEV_API_LIMIT_PER_MIN`       | leave unset (300)                                             | Data requests a minute each visitor address may make before getting "429 Too many requests"                                                                                                                                                               |
| `GEV_STATS_TOKEN`             | optional: a long random token, 24 characters or more          | Turns on your private visitor counter (below). Unset means no stats view                                                                                                                                                                                  |
| `GEV_VISITS_FILE`             | leave unset (the volume is used by itself)                    | Only to save visit counts somewhere else; `off` keeps them in memory                                                                                                                                                                                      |
| `GEV_TRUSTED_PROXY_HOPS`      | leave unset (2 on Railway, 1 elsewhere)                       | Only if Railway changes how it fills `X-Forwarded-For` (check below)                                                                                                                                                                                      |
| `GEV_ALLOWED_HOSTS`           | the site's address, e.g. `yourapp.up.railway.app`             | Otherwise the server refuses the host's address                                                                                                                                                                                                           |
| `GEV_KEY_SETUP_TRUSTED_PEERS` | `none`                                                        | Nobody on the host can reach Provider Settings (hosted mode already defaults to this; setting it makes it explicit)                                                                                                                                       |
| `RAILWAY_RUN_UID`             | `0`, only with a volume                                       | Lets the server write the volume; it drops back to the normal user at once                                                                                                                                                                                |
| `GEV_GNSS_HISTORY_FILE`       | leave unset (the volume is used by itself)                    | Only to save GNSS history somewhere else                                                                                                                                                                                                                  |
| `GEV_GNSS_POLLER`             | leave unset (on in hosted mode); `off` to stop it             | The server reads the aircraft feed by itself, so GNSS history fills with no browser open. That outgoing traffic also keeps Railway from putting the service to sleep. Off on your own computer unless set to `on`                                         |
| `GEV_GNSS_POLL_SECONDS`       | leave unset (120); 60 to 3600                                 | Seconds between two reads. 120 is 720 reads a day. adsb.lol allows 500 a day without a key, so without one set 180 or more (480 a day). With the 1,000 a day key, keep it at 87 or more. A long gap may let Railway put the service to sleep              |
| `GEV_ADSBLOL_API_KEY`         | your free adsb.lol key                                        | Raises the limit to 1,000 a day with the free "adhoc" key (request form), or 7,200 with a feeder key. The 30-day anonymous key stays at 500. How to get one: https://www.adsb.lol/docs/open-data/api/. Without it the server logs once that it has no key |

Never put the password in `.env.example`, a commit, an issue or a chat. If it leaks, change it on the host and restart.

## Switch on

1. In the host's settings for the service, set `GEV_HOSTED`, `GEV_SITE_PASSWORD`, `GEV_ALLOWED_HOSTS` and `GEV_KEY_SETUP_TRUSTED_PEERS` from the table and `GEV_ADSBLOL_API_KEY`; until you have a key, set `GEV_GNSS_POLL_SECONDS` to `180` (`GEV_GNSS_POLLER` can stay unset) (on Railway, the service's variables; exact screens to confirm in issue 16).
2. Start (or redeploy) the service. If the log says `GEV_HOSTED is on but GEV_SITE_PASSWORD is not set`, the password is missing: add it and start again.
3. Open the site. The browser asks for a user name and password. Type anything as the name and the password.
4. Check it is locked: open the site in a private window and press Cancel at the prompt. You should see "Password required." and no map.
5. Check the log shows `[gnss-poller] on` and, a few seconds later, `[gnss-poller] read ok`. A `read failed` line means the feed could not be read; the server keeps trying at each interval. A `running without an adsb.lol key` line means no usable key is set: add one, or keep the interval at 180 or more.
6. Leave it running. GNSS history fills from then on, with or without anyone on the page; a full 24 hours shows a day later, and "3 days ago" after three.

## Guest link (issue 59)

A secret link that opens the site without the password prompt, for example for a recruiter. Opening it sets a cookie for about 30 days and sends the browser to the map; the link's token is not in the address after that. Your own password keeps working as before.

1. Make a token in PowerShell (64 random hex characters):

   ```powershell
   $b=New-Object byte[] 32;[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b);-join($b|%{$_.ToString('x2')})
   ```

2. In Railway, add the service variable `GEV_GUEST_TOKEN` with that value.
3. Redeploy. The log says `[site-password] guest link on`. If it says the token is shorter than 24 characters, the link stays off: use a longer one.
4. Share `https://droneawareil.up.railway.app/guest/<token>`.

To revoke: change or delete `GEV_GUEST_TOKEN` in Railway and redeploy. Every guest cookie and the old link stop working at once. Changing the site password also revokes them.

Good to know:

- A wrong token gets the normal password prompt. After 10 wrong tries in 15 minutes from one address, that address gets only the prompt for the rest of the 15 minutes, even with the right token.
- Everyone with the link shares it. Treat it like a password: it stays in the guest's browser history, and the host's request logs may show it.
- The server never logs the token or the cookie.

## Public mode: open to everyone (issue 60)

Opens the hosted site with no password, for a live link on GitHub. Before switching it on:

- `docs/PUBLIC-RELEASE-CHECKLIST.md` allows it (items 2, Mapa, and 6, secrets and history scan, are still open there).
- A hard spending limit is set in Railway: every visit costs a little.
- The address check below has passed. Run it while the password is still on.

Then:

1. In Railway, add the service variable `GEV_PUBLIC` = `1`. Leave `GEV_SITE_PASSWORD` in place: public mode ignores it, so going private again is just deleting `GEV_PUBLIC`.
2. Redeploy. The log says `[site-password] public mode (GEV_PUBLIC): the site is open; GEV_SITE_PASSWORD is set but ignored.` and `[Docker] Public mode: Provider Settings trusts no address.`
3. Open the site in a private window: the map loads with no prompt.

To close it again: delete `GEV_PUBLIC` and redeploy. The password (and the guest link, if set) work again at once. Only exact on-words switch it on (`1`, `true`, `yes`, `on`); `0`, a typo or an empty value keep the site closed, and with no password the server refuses to start, as before.

What protects the hosted site (on in hosted mode, with or without a password):

- **Per-visitor limit.** Each visitor address may make 300 data (`/api`) requests a minute. Past that it gets "429 Too many requests" with a `Retry-After` time in seconds. Measured 2026-12-21: a page load makes 16 data requests, an open tab about 2 a minute, and each pan or zoom to a new area about 6. Someone moving the map 20 times a minute makes about 120, so 300 leaves room for that, reloads and a few people sharing one office network; a script hammering the data meets it within seconds. The Railway spending limit stays the real cost backstop.
- **Browser caching.** The app files carry a "keep this" header. Measured 2026-12-21 on the built site, served locally: first load 10.0 MB before and after; a reload 1.00 MB before and 0.96 MB after (the server already answered most reloads with short "not changed" replies); the big change is requests, as a reload now asks the server for 5 static files instead of 156. What is still downloaded is the live map data. The page itself is always checked with the server, so a new deploy shows at once; Cesium, aircraft models and icons can be up to a day old after an upgrade. Not yet measured through Railway: on the first deploy, check a reload in the browser's network panel (most files "from disk cache" or "memory cache").
- **Key settings locked.** The hosted server never has Provider Settings, and in public mode no address is trusted for it, whatever `GEV_KEY_SETUP_TRUSTED_PEERS` says.

### Address check (done 2026-12-21)

The per-visitor limit and the visitor counter need the visitor's real address. Measured live on 2026-12-21 with `GET /api/client-key-shape`, which answers the caller with only kinds (public or private, IPv4 or IPv6, port or not) and short salted tags, never an address:

- Railway sends `X-Forwarded-For` as **[visitor, Railway edge]**. The visitor entry stays the same across requests and equals `X-Real-IP`; the edge entry changes almost every request.
- A visitor-sent `X-Forwarded-For` or `X-Real-IP` is replaced by Railway, not passed on, so it cannot be forged.
- With the old default (trust 1 hop, take the last entry) the limit keyed on the changing edge address and never filled: 310 requests in 4 s, no 429, and the visitor counter counted edge servers as visitors. With 2 hops: 330 requests in 7 s gave 24 x 429 with `Retry-After`, and a faked header still got 429.
- So on Railway the code now trusts 2 hops by default (`server/standalone/client-ip.js`). `GEV_TRUSTED_PROXY_HOPS` overrides it.

To check again (for example if Railway changes its proxy): open `https://<site>/api/client-key-shape` a few times. The `key` tag must equal the first `forwarded` tag and stay the same across requests. The first 3 hosted `/api` requests after each deploy also log the same shape (`[api-rate-limit] address shape:`).

## Visitor counter (issue 61)

A private count of visits that only you can see. No outside analytics service, no cookies, no stored addresses. It runs in hosted mode, with or without a password.

What it counts, per day (Israel time), for the last 90 days:

- `loads`: times someone opened the site's page. Data requests, panning the map and pages that do not exist do not count.
- `visitors`: different visitors that day. A visitor is one network address on one day.
- `passwordLoads` / `passwordVisitors` and `guestLoads` / `guestVisitors`: only while the password is on, split by password or guest link.
- `bots`: page loads from programs that say they are a bot or a script. Not in `loads` or `visitors`.
- `restarted`: the server restarted that day (a redeploy), so someone who came back after it is counted twice.

How it stays private: the address is mixed with a random secret made fresh each day, which lives only in the server's memory and is thrown away at midnight. Only the day's totals are saved, to `visits.json` on the volume, so they survive a redeploy. Without the volume they reset on every redeploy.

Switch on:

1. Make a token with the same PowerShell line as the guest link above (use a new one, not the guest token).
2. In Railway, add the service variable `GEV_STATS_TOKEN` with that value, and redeploy.
3. The deploy log says `[visitor-stats] counting page loads, saving to /data/visits.json; stats view on`. If it says the token is shorter than 24 characters, the view stays off.
4. Open `https://droneawareil.up.railway.app/api/visits/<token>` (while the password is on, the browser asks for it first). You get the daily totals, newest first. Keep the link to yourself, like a password; it is not linked anywhere on the site. A wrong token gets the normal "Unknown API route" 404.

Each day, shortly after midnight Israel time, the Railway log has one line such as `[visitor-stats] 2026-12-21: 40 page loads, 12 visitors, 3 bot loads.`

Good to know:

- People sharing one network (an office, a school, a phone carrier) count as one visitor; one person on phone and laptop counts as two.
- Like the guest link, the token sits in the address, so Railway's request log may show it. To change it, set a new `GEV_STATS_TOKEN` and redeploy; the counts are kept.
- Counts before the 2026-12-21 hops fix are too high: each request counted as a new visitor (address check above).

## Keeping GNSS history across redeploys (Railway volume)

1. On the project canvas, right-click, choose Volume, and pick this service.
2. Set its mount path to `/data`.
3. In the service's variables add `RAILWAY_RUN_UID` = `0`, then redeploy.
4. The deploy log should say `[gnss-history] saving to /data/gnss-history.json`.

Without a volume the site works, but every redeploy erases the history.

## Switch off

1. Stop the service on the host (exact Railway steps to confirm in issue 16). The site is then unreachable.
2. Keep the volume if you want the GNSS history next time. History older than 3 days plus today is dropped on the next start anyway.
3. Do not switch off by removing the password. With `GEV_HOSTED=1` the server refuses to start without it, on purpose (unless `GEV_PUBLIC` is on).

## On your own computer

Nothing changes: with no `GEV_SITE_PASSWORD` the local site opens as before. To try the lock locally, put `GEV_SITE_PASSWORD=...` in your own `.env` (never committed) and restart `npm run dev`; delete the line to turn it off.

Codespaces is not detected as hosted. If you ever make a codespace port public, set `GEV_HOSTED=1` and the password first: a public port is open to anyone with the link.

## Limits

- Basic auth sends the password with every request, so use the host's HTTPS address only (Railway gives one).
- There is no lockout after wrong guesses. A long random password is what makes guessing useless.
- The per-visitor limit counts per address, so people behind one office or school network share 300 data requests a minute.
- In hosted mode the server serves the site built into the image, with a capped memory use, and Provider Settings is not there. To change the site, redeploy so the image is rebuilt.
- Everyone with the password shares it. To lock someone out, change the password.
