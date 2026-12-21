# Password-protected site: switching on and off (issue 14)

The site is private. Anyone who opens it must type the password first, for the pages and for every data request. Nothing outsiders can open goes up before the CAA email is answered (`docs/PUBLIC-RELEASE-CHECKLIST.md`). The password stays on until then.

How it works: `server/standalone/site-password.js` puts a browser password prompt (HTTP Basic auth) in front of everything the server answers. Any user name works; only the password counts. In hosted mode the server will not start without a password. Hosted mode is on with `GEV_HOSTED=1`, and also on by itself on Railway (it sees Railway's own `RAILWAY_PROJECT_ID`, `RAILWAY_ENVIRONMENT_ID` or `RAILWAY_SERVICE_ID`), so forgetting the flag there still fails closed.

## Settings (on the host, never in the repo)

| Setting | Value | Why |
| --- | --- | --- |
| `GEV_HOSTED` | `1` | Hosted mode: no password, no start |
| `GEV_SITE_PASSWORD` | a long random password, 12 characters or more (20+ is better) | The lock. Keep it in your password manager only |
| `GEV_GUEST_TOKEN` | optional: a long random token, 24 characters or more | Turns on the guest link (below). Unset means off |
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

## Keeping GNSS history across redeploys (Railway volume)

1. On the project canvas, right-click, choose Volume, and pick this service.
2. Set its mount path to `/data`.
3. In the service's variables add `RAILWAY_RUN_UID` = `0`, then redeploy.
4. The deploy log should say `[gnss-history] saving to /data/gnss-history.json`.

Without a volume the site works, but every redeploy erases the history.

## Switch off

1. Stop the service on the host (exact Railway steps to confirm in issue 16). The site is then unreachable.
2. Keep the volume if you want the GNSS history next time. History older than 3 days plus today is dropped on the next start anyway.
3. Do not switch off by removing the password. With `GEV_HOSTED=1` the server refuses to start without it, on purpose.

## On your own computer

Nothing changes: with no `GEV_SITE_PASSWORD` the local site opens as before. To try the lock locally, put `GEV_SITE_PASSWORD=...` in your own `.env` (never committed) and restart `npm run dev`; delete the line to turn it off.

Codespaces is not detected as hosted. If you ever make a codespace port public, set `GEV_HOSTED=1` and the password first: a public port is open to anyone with the link.

## Limits

- Basic auth sends the password with every request, so use the host's HTTPS address only (Railway gives one).
- There is no lockout after wrong guesses. A long random password is what makes guessing useless.
- In hosted mode the server serves the site built into the image, with a capped memory use, and Provider Settings is not there. To change the site, redeploy so the image is rebuilt.
- Everyone with the password shares it. To lock someone out, change the password.
