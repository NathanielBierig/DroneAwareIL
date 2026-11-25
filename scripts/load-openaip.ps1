# One paste: asks for your OpenAIP key (hidden), downloads airspaces for Israel,
# Palestine (Gaza, West Bank), Lebanon, Syria and Egypt, then rebuilds the zone
# file and the coverage file. The key lives only in this window, never on disk.
# Zones are clipped to the region box. A neighbour (LB, SY, EG) only leaves the
# grey "no zone data" area if OpenAIP returned at least 5 zones there.
# Afterwards check `git diff --stat` and run the zones and briefing tests before committing.
$secure = Read-Host 'Paste your OpenAIP API key and press Enter' -AsSecureString
$env:OPENAIP_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
node tools/zones/fetch-openaip.mjs
if ($LASTEXITCODE -eq 0) {
  node tools/zones/build-region-zones.mjs
  node tools/zones/build-coverage.mjs
}
Remove-Item Env:OPENAIP_API_KEY
