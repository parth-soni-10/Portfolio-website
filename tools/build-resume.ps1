# Print the maintained resume source to the public, self-hosted PDF.
# Usage: pwsh tools/build-resume.ps1 [-ChromePath C:\path\to\chrome.exe]
param([string]$ChromePath)
$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..')
$source = Join-Path $PSScriptRoot 'resume.html'
if (!(Test-Path $source)) { throw "Missing resume source: $source" }
if (!$ChromePath) {
  $candidates = @(
    'C:\Program Files\Google\Chrome\Application\chrome.exe',
    'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
    'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
    'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
  )
  $ChromePath = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (!$ChromePath || !(Test-Path $ChromePath)) {
  throw 'Chrome/Edge not found. Pass -ChromePath with a Chromium executable.'
}
$out = Join-Path $root 'parth-soni-resume.pdf'
$url = ([System.Uri]$source).AbsoluteUri
& $ChromePath --headless=new --disable-gpu --no-sandbox --no-pdf-header-footer --print-to-pdf="$out" "$url"
if ($LASTEXITCODE -ne 0 -or !(Test-Path $out)) { throw "Resume PDF generation failed ($LASTEXITCODE)" }
Write-Output "wrote parth-soni-resume.pdf ($([math]::Round((Get-Item $out).Length / 1KB)) KB)"
