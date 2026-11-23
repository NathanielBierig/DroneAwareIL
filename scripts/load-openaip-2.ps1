# Asks for your OpenAIP key (hidden), downloads Israel airspaces, rebuilds the zone file.
# The key lives only in this window, never on disk.
$secure = Read-Host 'Paste your OpenAIP API key and press Enter' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
$key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
if ([string]::IsNullOrWhiteSpace($key)) { Write-Host 'No key entered. Nothing done.'; exit 1 }
$env:OPENAIP_API_KEY = $key
node tools/zones/fetch-openaip.mjs
if ($LASTEXITCODE -eq 0) { node tools/zones/build-region-zones.mjs }
Remove-Item Env:OPENAIP_API_KEY
