#Requires -Version 5.1
<#
.SYNOPSIS
  Blackout (blackout-ai) — Zero-Telemetry Local Runner for Windows.
  Binds strictly to 127.0.0.1. Verifies exact SHA-256 hashes before execution.
#>
param(
  [string]$Model = "",
  [int]$Port = 8080,
  [int]$Ctx = 8192,
  [int]$GpuLayers = 99,
  [int]$Threads = 0,
  [switch]$Offline,
  [switch]$DownloadOnly,
  [switch]$List,
  [switch]$UseVulkan,
  [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"

$KitDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$CatalogPath = Join-Path $KitDir "models\catalog.json"
$ModelsDir = Join-Path $KitDir "models"
$BinDir = Join-Path $KitDir "bin"
$UiDir = Join-Path $KitDir "ui"

$Catalog = Get-Content -Raw -Path $CatalogPath -Encoding UTF8 | ConvertFrom-Json

function Show-Models {
  Write-Host "=== Catalog Models ==="
  $i = 1
  foreach ($m in $Catalog.models) {
    $localPath = Join-Path $ModelsDir $m.filename
    $mark = if (Test-Path $localPath) { "[LOCAL]" } else { "[DOWNLOAD]" }
    Write-Host ("  {0}) [{1,-11}] {2,-28} {3,5:N2} GB  {4}  {5}" -f $i, $m.tier, $m.id, $m.size_gb, $mark, $m.name)
    $i++
  }
}

if ($List) {
  Show-Models
  exit 0
}

function Find-LlamaServer {
  $direct = Join-Path $BinDir "llama-server.exe"
  if (Test-Path $direct) { return $direct }
  $found = Get-ChildItem -Path $BinDir -Filter "llama-server.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($found) { return $found.FullName }
  $cmd = Get-Command llama-server.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  return $null
}

function Ensure-LlamaServer {
  $bin = Find-LlamaServer
  if ($bin) { return $bin }

  if ($Offline) {
    throw "llama-server.exe not found in $BinDir and -Offline mode is enabled."
  }

  $arch = $env:PROCESSOR_ARCHITECTURE
  if ($arch -eq "ARM64") {
    $asset = "llama-b13525-bin-win-cpu-arm64.zip"
  } elseif ($UseVulkan) {
    $asset = "llama-b13525-bin-win-vulkan-x64.zip"
  } else {
    $asset = "llama-b13525-bin-win-cpu-x64.zip"
  }

  $assetInfo = $Catalog.llama_cpp.assets.$asset
  if (-not $assetInfo) { throw "Asset $asset not found in catalog.json" }

  New-Item -ItemType Directory -Force -Path $BinDir | Out-Null
  $zipPath = Join-Path $BinDir $asset
  Write-Host "Downloading llama.cpp runtime ($asset)..."
  Invoke-WebRequest -Uri $assetInfo.url -OutFile $zipPath -UseBasicParsing

  if ($assetInfo.sha256) {
    Write-Host "Verifying runtime SHA-256..."
    $actual = (Get-FileHash -Algorithm SHA256 -Path $zipPath).Hash.ToLowerInvariant()
    if ($actual -ne $assetInfo.sha256.ToLowerInvariant()) {
      Remove-Item -Force $zipPath
      throw "FATAL: Runtime SHA-256 mismatch! Expected $($assetInfo.sha256), got $actual"
    }
    Write-Host "Runtime SHA-256 verified OK."
  }

  Expand-Archive -Path $zipPath -DestinationPath $BinDir -Force
  Remove-Item -Force $zipPath

  $bin = Find-LlamaServer
  if (-not $bin) { throw "Extracted archive did not contain llama-server.exe" }
  return $bin
}

function Resolve-AndVerifyModel([string]$Target) {
  if (Test-Path $Target) { return (Resolve-Path $Target).Path }

  $entry = $Catalog.models | Where-Object { $_.id -eq $Target } | Select-Object -First 1
  if (-not $entry) { throw "Model '$Target' not found as a local file or catalog ID." }

  New-Item -ItemType Directory -Force -Path $ModelsDir | Out-Null
  $modelPath = Join-Path $ModelsDir $entry.filename

  if (-not (Test-Path $modelPath)) {
    if ($Offline) {
      throw "Model $modelPath not found and -Offline mode is enabled."
    }
    Write-Host "Downloading $($entry.filename) ($($entry.size_gb) GB)..."
    Invoke-WebRequest -Uri $entry.download_url -OutFile "$modelPath.part" -UseBasicParsing
    Move-Item -Force "$modelPath.part" $modelPath
  }

  Write-Host "Verifying model SHA-256 for $($entry.filename)..."
  $actual = (Get-FileHash -Algorithm SHA256 -Path $modelPath).Hash.ToLowerInvariant()
  if ($actual -ne $entry.sha256.ToLowerInvariant()) {
    Move-Item -Force $modelPath "$modelPath.bad"
    throw "FATAL: Model SHA-256 mismatch! Expected $($entry.sha256), got $actual. The corrupt file was moved to $modelPath.bad. Re-run to download it again."
  }
  Write-Host "Model SHA-256 verified OK."
  return $modelPath
}

if ([string]::IsNullOrWhiteSpace($Model)) {
  Show-Models
  $choice = Read-Host "Select model number (or enter path to a .gguf file)"
  if (Test-Path $choice) {
    $Model = $choice
  } else {
    $idx = 0
    if ([int]::TryParse($choice, [ref]$idx) -and $idx -ge 1 -and $idx -le $Catalog.models.Count) {
      $Model = $Catalog.models[$idx - 1].id
    } else {
      $Model = $choice
    }
  }
}

$ServerBin = Ensure-LlamaServer
$ModelPath = Resolve-AndVerifyModel $Model

if ($DownloadOnly) {
  Write-Host "Ready (offline): runtime=$ServerBin model=$ModelPath"
  exit 0
}

$ArgsList = @(
  "-m", $ModelPath,
  "--host", "127.0.0.1",
  "--port", "$Port",
  "-c", "$Ctx",
  "-ngl", "$GpuLayers",
  "--path", $UiDir
)
if ($Threads -gt 0) {
  $ArgsList += @("-t", "$Threads")
}

Write-Host ""
Write-Host "=================================================="
Write-Host " Blackout — Free, unrestricted AI that runs with your Wi-Fi off."
Write-Host " Model: $ModelPath"
Write-Host " URL:   http://127.0.0.1:$Port"
Write-Host " Bind:  127.0.0.1 ONLY (zero telemetry)"
Write-Host "=================================================="
Write-Host ""

if (-not $NoBrowser) {
  Write-Host " Opening http://127.0.0.1:$Port in your browser when ready (use -NoBrowser to disable)..."
  try {
    # Background job waits for /health (up to ~30s), then opens the default browser.
    $null = Start-Job -ScriptBlock {
      param($Port)
      $url = "http://127.0.0.1:$Port"
      for ($i = 0; $i -lt 60; $i++) {
        try {
          $null = Invoke-WebRequest -Uri "$url/health" -UseBasicParsing -TimeoutSec 2
          Start-Process $url
          return
        } catch {
          Start-Sleep -Milliseconds 500
        }
      }
    } -ArgumentList $Port
  } catch {
    # Headless / restricted environments: just print the URL and keep going.
  }
}

& $ServerBin @ArgsList

