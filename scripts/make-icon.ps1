# Converts build/logo.png to the Wavezz app icons (PNG + ICO) with GDI+.
# Usage: powershell -ExecutionPolicy Bypass -File scripts/make-icon.ps1
Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$buildDir = Join-Path $root 'build'
New-Item -ItemType Directory -Force -Path $buildDir | Out-Null

$size = 512
$source = [System.Drawing.Bitmap]::new((Join-Path $buildDir 'logo.png'))
$left = $source.Width
$top = $source.Height
$right = -1
$bottom = -1
for ($y = 0; $y -lt $source.Height; $y++) {
  for ($x = 0; $x -lt $source.Width; $x++) {
    if ($source.GetPixel($x, $y).A -ge 32) {
      if ($x -lt $left) { $left = $x }
      if ($x -gt $right) { $right = $x }
      if ($y -lt $top) { $top = $y }
      if ($y -gt $bottom) { $bottom = $y }
    }
  }
}
if ($right -lt 0) { $source.Dispose(); throw 'logo.png is entirely transparent.' }
$crop = New-Object System.Drawing.Rectangle($left, $top, ($right - $left + 1), ($bottom - $top + 1))
$bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.Clear([System.Drawing.Color]::Transparent)
$scale = 400 / [Math]::Max($crop.Width, $crop.Height)
$width = [int]($crop.Width * $scale)
$height = [int]($crop.Height * $scale)
$destination = New-Object System.Drawing.Rectangle(([int](($size - $width) / 2)), ([int](($size - $height) / 2)), $width, $height)
$g.DrawImage($source, $destination, $crop, [System.Drawing.GraphicsUnit]::Pixel)
$g.Dispose()
$source.Dispose()

$pngPath = Join-Path $buildDir 'icon.png'
$bmp.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host "Wrote $pngPath"

# Multi-size ICO with PNG payloads (16→256 px), the format Windows expects.
$sizes = @(16, 24, 32, 48, 64, 128, 256)
$payloads = @()
foreach ($s in $sizes) {
  $scaled = New-Object System.Drawing.Bitmap($s, $s, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $sg = [System.Drawing.Graphics]::FromImage($scaled)
  $sg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $sg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $sg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $sg.DrawImage($bmp, 0, 0, $s, $s)
  $sg.Dispose()
  $mem = New-Object System.IO.MemoryStream
  $scaled.Save($mem, [System.Drawing.Imaging.ImageFormat]::Png)
  $payloads += ,$mem.ToArray()
  $mem.Dispose()
  $scaled.Dispose()
}

$icoPath = Join-Path $buildDir 'icon.ico'
$stream = New-Object System.IO.MemoryStream
$writer = New-Object System.IO.BinaryWriter($stream)
$writer.Write([UInt16]0)                 # reserved
$writer.Write([UInt16]1)                 # type: icon
$writer.Write([UInt16]$sizes.Count)      # image count

$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $s = $sizes[$i]
  $bytes = $payloads[$i]
  $dim = if ($s -ge 256) { 0 } else { $s }
  $writer.Write([byte]$dim)
  $writer.Write([byte]$dim)
  $writer.Write([byte]0)                 # palette size
  $writer.Write([byte]0)                 # reserved
  $writer.Write([UInt16]1)               # color planes
  $writer.Write([UInt16]32)              # bits per pixel
  $writer.Write([UInt32]$bytes.Length)
  $writer.Write([UInt32]$offset)
  $offset += $bytes.Length
}
foreach ($bytes in $payloads) { $writer.Write($bytes) }
$writer.Flush()
[System.IO.File]::WriteAllBytes($icoPath, $stream.ToArray())
$writer.Dispose()
$stream.Dispose()
Write-Host "Wrote $icoPath"

$bmp.Dispose()
