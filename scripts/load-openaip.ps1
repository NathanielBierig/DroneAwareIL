# One paste: asks for your OpenAIP key (hidden), downloads Israel airspaces,
# and rebuilds the zone file. The key lives only in this window, never on disk.
$secure = Read-Host 'Paste your OpenAIP API key and press Enter' -AsSecureString
$env:OPENAIP_API_KEY = REMOVED_OPENAIP_KEY
[Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
node tools/zones/fetch-openaip.mjs
if ($LASTEXITCODE -eq 0) { node tools/zones/build-region-zones.mjs }
Remove-Item Env:OPENAIP_API_KEY
