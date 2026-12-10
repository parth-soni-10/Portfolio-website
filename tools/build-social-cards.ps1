# Regenerate the 1200x630 Open Graph cards used by generated project pages.
# Windows PowerShell + System.Drawing; no npm dependencies. Run after changing
# a project panel's image, then run node tools/build-projects.mjs and commit both.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Resolve-Path (Join-Path $PSScriptRoot '..')
$map = [ordered]@{
  'content-tracking-dashboard' = 'project-content-dashboard.jpeg'
  'formula-1-telemetry-analysis' = 'project-f1-telemetry.jpeg'
  'job-ad-scraper' = 'project-job-ad-scraper.jpeg'
  'irish-visa-decision-tracker' = 'project-visa-tracker.jpeg'
  'excel-python-eda' = 'project-eda.jpeg'
  'pink-eye-cnn' = 'project-pinkeye.jpeg'
  'interactive-tableau-dashboards' = 'project-tableau.jpeg'
  'terralens-earth' = 'project-terralens.jpeg'
  'rbi-weekly-dashboard' = 'project-rbi-weekly-dashboard.jpeg'
  'csnl-module-picker' = 'project-csnl-module-picker.jpeg'
  'cents-expense-tracker' = 'project-cents-expense-tracker.jpeg'
  'herbarium-expense-tracker' = 'project-herbarium-expense-tracker.jpeg'
}
$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
foreach ($slug in $map.Keys) {
  $sourcePath = Join-Path $root $map[$slug]
  if (!(Test-Path $sourcePath)) { throw "Missing project image: $sourcePath" }
  $src = [System.Drawing.Image]::FromFile($sourcePath)
  $bmp = New-Object System.Drawing.Bitmap(1200, 630)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::FromArgb(15, 15, 15))
  # Cover the social frame, cropping only the excess centre band.
  $scale = [Math]::Max(1200 / $src.Width, 630 / $src.Height)
  $w = [int][Math]::Ceiling($src.Width * $scale)
  $h = [int][Math]::Ceiling($src.Height * $scale)
  $x = [int]((1200 - $w) / 2)
  $y = [int]((630 - $h) / 2)
  $g.DrawImage($src, (New-Object System.Drawing.Rectangle($x, $y, $w, $h)))
  $params = New-Object System.Drawing.Imaging.EncoderParameters(1)
  $params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]88)
  $out = Join-Path $root "og-$slug.jpg"
  $bmp.Save($out, $codec, $params)
  $params.Dispose(); $g.Dispose(); $bmp.Dispose(); $src.Dispose()
  Write-Output "$slug -> og-$slug.jpg"
}
