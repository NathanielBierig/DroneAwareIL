# Password-protected site: switching on and off (issue 14)

The site is private. Anyone who opens it must type the password first, for the pages and for every data request. Public mode (below, issue 60) can open it to everyone on purpose. Nothing outsiders can open goes up before the CAA email is answered (`docs/PUBLIC-RELEASE-CHECKLIST.md`). The password stays on until then.

How it works: `server/standalone/site-password.js` puts a browser password prompt (HTTP Basic auth) in front of everything the server answers. Any user name works; only the password counts. In hosted mode the server will not start without a password. Hosted mode is on with `GEV_HOSTED=1`, and also on by itself on Railway (it sees Railway's own `RAILWAY_PROJECT_ID`, `RAILWAY_ENVIRONMENT_ID` or `RAILWAY_SERVICE_ID`), so forgetting the flag there still fails closed.

## Settings (on the host, never in the repo)

| Setting | Value | Why |
| --- | --- | --- |
| `GEV_HOSTED` | `1` | Hosted mode: no password, no start |
| `GEV_SITE_PASSWORD` | a long random password, 12 characters or more (20+ is better) | The lock. Keep it in your password manager only |
| `GEV_GUEST_TOKEN` | optional: a long random token, 24 characters or more | Turns on the guest link (below). Unset means off |
| `GEV_PUBLIC` | leave unset; `1` only to open the site to everyone (below) | Public mode: no password at all. Without it, no password still means no start |
| `GEV_API_LIMIT_PER_MIN` | leave unset (120) | Data requests a minute each visitor address may make before getting "429 Too many requests" |
| `GEV_TRUSTED_PROXY_HOPS` | leave unset (1) | Only if the post-deploy check below shows Railway adds an extra hop |
| `GEV_ALLOWED_HOSTS` | the site's address, e.g. `yourapp.up.railway.app` | Otherwise the server refuses the host's address |
| `GEV_KEY_SETUP_TRUSTED_PEERS` | `none` | Nobody on the host can reach Provider Settings (hosted mode already defaults to this; setting it makes it explicit) |
| `RAILWAY_RUN_UID` | `0`, only with a volume | Lets the server write the volume; it drops back to the normal user at once |
| `GEV_GNSS_HISTORY_FILE` | leave unset (the volume is used by itself) | Only to save GNSS history somewhere else |
| `GEV_GNSS_POLLER` | leave unset (on in hosted mode); `off` to stop it | The server reads the aircraft feed by itself, so GNSS history fills with no browser open. That outgoing traffic also keeps Railway from putting the service to sleep. Off on your own computer unless set to `on` |
| `GEV_GNSS_POLL_SECONDS` | leave unset (120); 60 to 3600 | Seconds between two reads. 120 is 720 reads a day. adsb.lol allows 500 a day without a key, so without one set 180 or more (480 a day). With the 1,000 a day key, keep it at 87 or more. A long gap may let Railway put the service to sleep |
| `GEV_ADSBLOL_API_KEY` | your free adsb.lol key | Raises the limit to 1,000 a day with the free "adhoc" key (request form), or 7,200 with a feeder key. The 30-day anonymous key stays at 500. How to get one: https://www.adsb.lol/docs/open-data/api/. Without it the server logs once that it has no key |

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

Opens the hosted site with no password, for a live link on GitHub. Before switching it on, `docs/PUBLIC-RELEASE-CHECKLIST.md` must allow it (item 2, Mapa, is still open there), and set a hard spending limit in Railway first: every visit costs a little.

1. In Railway, add the service variable `GEV_PUBLIC` = `1`. Leave `GEV_SITE_PASSWORD` in place: public mode ignores it, so going private again is just deleting `GEV_PUBLIC`.
2. Redeploy. The log says `[site-password] public mode (GEV_PUBLIC): the site is open; GEV_SITE_PASSWORD is set but ignored.` and `[Docker] Public mode: Provider Settings trusts no address.`
3. Open the site in a private window: the map loads with no prompt.
4. Run the address check below once.

To close it again: delete `GEV_PUBLIC` and redeploy. The password (and the guest link, if set) work again at once. Only exact on-words switch it on (`1`, `true`, `yes`, `on`); `0`, a typo or an empty value keep the site closed, and with no password the server refuses to start, as before.

What protects an open site (on in hosted mode, with or without a password):
- **Per-visitor limit.** Each visitor address may make 120 data (`/api`) requests a minute. Past that it gets "429 Too many requests" with a `Retry-After` time in seconds. Measured 2026-12-21: a page load makes 16 data requests and an open tab about 2 a minute, so 120 is about seven full reloads in one minute; normal use never meets it, a script hammering the data does within seconds.
- **Browser caching.** The app files carry a "keep this" header, so a returning visitor downloads only the live data. Measured 2026-12-21 on the built site: first load 10.0 MB, reload 0.96 MB (all of it live map data), and static file requests on a reload down from 156 to 5. The page itself is always checked with the server, so a new deploy shows at once; Cesium, aircraft models and icons can be up to a day old after an upgrade.
- **Key settings locked.** The hosted server never has Provider Settings, and in public mode no address is trusted for it, whatever `GEV_KEY_SETUP_TRUSTED_PEERS` says.

### Address check after the first public deploy

The per-visitor limit needs the visitor's real address. Behind Railway's proxy the server takes the last address in the `X-Forwarded-For` header, the one Railway's proxy adds; anything before it was typed by the visitor and is ignored. Railway's docs do not describe this header (checked 2026-12-21), so check it once. In PowerShell, replace the address with the site's:

```powershell
$u='https://droneawareil.up.railway.app/api/flights'; 1..130 | % { try { (Invoke-WebRequest $u -Headers @{'X-Forwarded-For'="10.0.0.$_"; 'X-Real-IP'="10.0.0.$_"} -UseBasicParsing).StatusCode } catch { $_.Exception.Response.StatusCode.value__ } } | Group-Object | Select Name,Count
```

- **Good:** about 120 answers of `200`, then `429`. A forged header per request did not give a fresh allowance.
- **Bad, every request `200`:** the forged header got through (Railway passes it on). Set `GEV_PUBLIC` off again and report it.
- Then open the site on your phone over mobile data (not Wi-Fi) within that minute. It must load normally. If it gets 429 too, every visitor shares one address (Railway adds an extra hop): set `GEV_TRUSTED_PROXY_HOPS` = `2`, redeploy and repeat.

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
- The per-visitor limit counts per address, so people behind one office or school network share 120 data requests a minute.
- In hosted mode the server serves the site built into the image, with a capped memory use, and Provider Settings is not there. To change the site, redeploy so the image is rebuilt.
- Everyone with the password shares it. To lock someone out, change the password.
