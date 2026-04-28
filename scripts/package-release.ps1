$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$manifestPath = Join-Path $repoRoot "manifest.json"

if (-not (Test-Path $manifestPath)) {
    throw "manifest.json not found at $manifestPath"
}

$manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
$version = $manifest.version

if ([string]::IsNullOrWhiteSpace($version)) {
    throw "Unable to determine extension version from manifest.json"
}

$releaseDir = Join-Path $repoRoot "release"
$stagingDir = Join-Path $releaseDir "staging"
$zipName = "ZeroScroll-v$version.zip"
$zipPath = Join-Path $releaseDir $zipName

$itemsToPackage = @(
    "manifest.json",
    "background.js",
    "content.js",
    "popup.html",
    "popup.css",
    "popup.js",
    "sidebar.css",
    "icons",
    "platforms"
)

New-Item -ItemType Directory -Path $releaseDir -Force | Out-Null

if (Test-Path $stagingDir) {
    Remove-Item $stagingDir -Recurse -Force
}

if (Test-Path $zipPath) {
    Remove-Item $zipPath -Force
}

New-Item -ItemType Directory -Path $stagingDir -Force | Out-Null

foreach ($relativePath in $itemsToPackage) {
    $sourcePath = Join-Path $repoRoot $relativePath

    if (-not (Test-Path $sourcePath)) {
        throw "Required release asset not found: $relativePath"
    }

    $destinationPath = Join-Path $stagingDir $relativePath
    $parentDir = Split-Path -Parent $destinationPath

    if (-not (Test-Path $parentDir)) {
        New-Item -ItemType Directory -Path $parentDir -Force | Out-Null
    }

    Copy-Item $sourcePath $destinationPath -Recurse -Force
}

Compress-Archive -Path (Join-Path $stagingDir "*") -DestinationPath $zipPath -CompressionLevel Optimal
Remove-Item $stagingDir -Recurse -Force

Write-Output "Created release package: $zipPath"
