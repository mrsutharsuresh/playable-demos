#requires -Version 5.1
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$root = $PSScriptRoot
$gamesDir = Join-Path $root 'games'
$releaseDir = Join-Path $root 'release'

New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null

$games = @(
    @{ Slug = 'mango-match'; Files = @('index.html', 'core.js', 'game.js', 'style.css') },
    @{ Slug = 'tube-tidy'; Files = @('index.html', 'core.js', 'game.js', 'style.css') },
    @{ Slug = 'cloud-courier'; Files = @('index.html', 'core.js', 'game.js', 'style.css', 'courier.css') },
    @{ Slug = 'number-bloom'; Files = @('index.html', 'core.js', 'game.js', 'style.css') },
    @{ Slug = 'memory-parade'; Files = @('index.html', 'core.js', 'game.js', 'style.css') }
)

$sums = @()
foreach ($g in $games) {
    $slug = $g.Slug
    $srcDir = Join-Path $gamesDir $slug
    $zipPath = Join-Path $releaseDir "$slug.zip"
    if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }

    $stage = Join-Path $env:TEMP "pk-stage-$slug"
    if (Test-Path -LiteralPath $stage) { Remove-Item -Recurse -Force -LiteralPath $stage }
    New-Item -ItemType Directory -Force -Path $stage | Out-Null

    foreach ($f in $g.Files) {
        $srcFile = Join-Path $srcDir $f
        if (-not (Test-Path -LiteralPath $srcFile -PathType Leaf)) {
            throw "Missing required runtime file: $srcFile"
        }
        Copy-Item -LiteralPath $srcFile -Destination (Join-Path $stage $f) -Force
    }

    Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zipPath -CompressionLevel Optimal
    Remove-Item -Recurse -Force -LiteralPath $stage

    $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $zipPath).Hash.ToLower()
    $size = (Get-Item -LiteralPath $zipPath).Length
    $sums += "$hash  $slug.zip"
    Write-Host ("Built {0}.zip ({1} bytes) sha256={2}" -f $slug, $size, $hash)
}

$sums | Set-Content -LiteralPath (Join-Path $releaseDir 'SHA256SUMS.txt') -Encoding UTF8
Write-Host "Wrote release/SHA256SUMS.txt"
