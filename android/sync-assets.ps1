$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $MyInvocation.MyCommand.Path
$sourceRoot = Split-Path -Parent $project
$assetRoot = Join-Path $project 'app/src/main/assets'
$games = @('mango-match', 'tube-tidy', 'cloud-courier', 'number-bloom', 'memory-parade')
$runtimeFiles = @('index.html', 'core.js', 'style.css', 'game.js', 'cover.svg')
$runtimeFilesByGame = @{ 'cloud-courier' = @('courier.css') }
$youtubeSdk = '<script src="https://www.youtube.com/game_api/v1"></script>'

foreach ($game in $games) {
    $source = Join-Path (Join-Path $sourceRoot 'games') $game
    $destination = Join-Path (Join-Path $assetRoot 'games') $game
    New-Item -ItemType Directory -Force -Path $destination | Out-Null
    $files = $runtimeFiles + $runtimeFilesByGame[$game] | Where-Object { $_ }
    foreach ($name in $files) {
        $sourceFile = Join-Path $source $name
        if (-not (Test-Path -LiteralPath $sourceFile -PathType Leaf)) {
            throw "Required game runtime file missing: $sourceFile"
        }
        $destinationFile = Join-Path $destination $name
        if ($name -eq 'index.html') {
            $html = Get-Content -LiteralPath $sourceFile -Raw
            if (-not $html.Contains($youtubeSdk)) { throw "Expected YouTube SDK tag missing from $sourceFile" }
            $html = $html.Replace($youtubeSdk, '')
            if ($html -match '(?i)(?:src|href)\s*=\s*["'']https?://') { throw "External resource reference remains in Android game page: $sourceFile" }
            Set-Content -LiteralPath $destinationFile -Value $html -Encoding utf8
        } else {
            Copy-Item -LiteralPath $sourceFile -Destination $destinationFile -Force
        }
    }
}
Write-Output "Synchronized five offline games into $assetRoot"
