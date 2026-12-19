#Requires -Version 5.1
<#
.SYNOPSIS
  Blackout v2 (blackout-ai) — Zero-Telemetry Local Runner for Windows.
  Binds to 127.0.0.1 by default (or 0.0.0.0 with -Lan for local Wi-Fi/hotspot sharing).
#>
param(
  [string]$Model = "",
  [int]$Port = 8080,
  [int]$Ctx = 8192,
  [int]$GpuLayers = 99,
  [int]$Threads = 0,
  [switch]$Lan,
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
$WorkspaceDir = Join-Path $KitDir "workspace"
$MapsDir = Join-Path $KitDir "maps"
$Companion = Join-Path $KitDir "scripts\blackout_server.py"

$Catalog = Get-Content -Raw -Path $CatalogPath -Encoding UTF8 | ConvertFrom-Json

function Show-Models {
  Write-Host "=== Catalog Models ==="
  $i = 1
  foreach ($m in $Catalog.models) {
    $localPath = Join-Path $ModelsDir $m.filename
    $mark = if (Test-Path $localPath) { "[LOCAL]" } else { "[DOWNLOAD]" }
    $vis = if ($m.vision) { " [VISION]" } else { "" }
    Write-Host ("  {0,2}) [{1,-11}] {2,-28} {3,5:N2} GB  {4,-10} {5}{6}" -f $i, $m.tier, $m.id, $m.size_gb, $mark, $m.name, $vis)
    $i++
  }
}

if ($List) {
  Show-Models
  exit 0
}

function Find-Python {
  foreach ($cmd in @("python", "python3", "py")) {
    $found = Get-Command $cmd -ErrorAction SilentlyContinue
    if ($found) { return $found.Source }
  }
  throw "Python 3 is required for Blackout v2 companion server. Install Python 3 from python.org."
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

function Ensure-VerifiedFile([string]$DestPath, [string]$Url, [string]$ExpectedSha, [string]$Label) {
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $DestPath) | Out-Null
  if (-not (Test-Path $DestPath)) {
    if ($Offline) { throw "$DestPath not found and -Offline mode is enabled." }
    Write-Host "Downloading $Label..."
    Invoke-WebRequest -Uri $Url -OutFile "$DestPath.part" -UseBasicParsing
    Move-Item -Force "$DestPath.part" $DestPath
  }
  Write-Host "Verifying SHA-256 for $Label..."
  $actual = (Get-FileHash -Algorithm SHA256 -Path $DestPath).Hash.ToLowerInvariant()
  if ($actual -ne $ExpectedSha.ToLowerInvariant()) {
    Move-Item -Force $DestPath "$DestPath.bad"
    throw "FATAL: SHA-256 mismatch for $Label! Expected $ExpectedSha, got $actual."
  }
  Write-Host "Verified SHA-256 OK: $Label"
}

function Resolve-AndVerifyModel([string]$Target) {
  if (Test-Path $Target) {
    $resolved = (Resolve-Path $Target).Path
    return @{ Path = $resolved; Mmproj = ""; Name = (Split-Path -Leaf $resolved); Vision = $false }
  }

  $entry = $Catalog.models | Where-Object { $_.id -eq $Target } | Select-Object -First 1
  if (-not $entry) { throw "Model '$Target' not found as a local file or catalog ID." }

  $modelPath = Join-Path $ModelsDir $entry.filename
  Ensure-VerifiedFile $modelPath $entry.download_url $entry.sha256 "$($entry.filename) ($($entry.size_gb) GB)"

  $mmprojPath = ""
  if ($entry.mmproj_filename -and $entry.mmproj_url -and $entry.mmproj_sha256) {
    $mmprojPath = Join-Path $ModelsDir $entry.mmproj_filename
    Ensure-VerifiedFile $mmprojPath $entry.mmproj_url $entry.mmproj_sha256 "$($entry.mmproj_filename) (vision projector)"
  }

  return @{ Path = $modelPath; Mmproj = $mmprojPath; Name = $entry.name; Vision = [bool]$entry.vision }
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

$PythonBin = Find-Python
$ServerBin = Ensure-LlamaServer
$ModelInfo = Resolve-AndVerifyModel $Model

if ($DownloadOnly) {
  Write-Host "Ready (offline): runtime=$ServerBin model=$($ModelInfo.Path) mmproj=$($ModelInfo.Mmproj)"
  exit 0
}

$LlamaPort = $Port + 1
New-Item -ItemType Directory -Force -Path $WorkspaceDir | Out-Null
New-Item -ItemType Directory -Force -Path $MapsDir | Out-Null

$LlamaArgs = @("-m", $ModelInfo.Path, "--host", "127.0.0.1", "--port", "$LlamaPort", "-c", "$Ctx", "-ngl", "$GpuLayers")
if ($ModelInfo.Mmproj) { $LlamaArgs += @("--mmproj", $ModelInfo.Mmproj) }
if ($Threads -gt 0) { $LlamaArgs += @("-t", "$Threads") }

$CompanionArgs = @(
  $Companion,
  "--port", "$Port",
  "--llama-url", "http://127.0.0.1:$LlamaPort",
  "--ui-dir", $UiDir,
  "--workspace-dir", $WorkspaceDir,
  "--maps-dir", $MapsDir,
  "--model-name", $ModelInfo.Name
)
if ($ModelInfo.Vision) { $CompanionArgs += "--vision" }
if ($Lan) { $CompanionArgs += "--lan" }

$LanIp = (& $PythonBin $Companion --lan-ip 2>$null)
if (-not $LanIp) { $LanIp = "127.0.0.1" }
$LocalUrl = "http://127.0.0.1:$Port"
$LanUrl = "http://" + $LanIp + ":" + $Port

Write-Host ""
Write-Host "=================================================="
Write-Host " Blackout v2 — Free, unrestricted offline AI"
Write-Host " Model:     $($ModelInfo.Name)"
if ($ModelInfo.Vision) { Write-Host " Vision:    ENABLED (drop photos into chat)" }
Write-Host " Local URL: $LocalUrl"
if ($Lan) {
  Write-Host " Wi-Fi URL: $LanUrl  (LAN / Hotspot mode)"
} else {
  Write-Host " Bind:      127.0.0.1 ONLY (add -Lan to share on Wi-Fi)"
}
Write-Host "=================================================="
if ($Lan) {
  Write-Host ""
  Write-Host "Scan from any phone on the same Wi-Fi or hotspot:"
  & $PythonBin $Companion --qr $LanUrl
}
Write-Host ""

$LlamaProc = Start-Process -FilePath $ServerBin -ArgumentList $LlamaArgs -PassThru -NoNewWindow
try {
  if (-not $NoBrowser) {
    Write-Host " Opening $LocalUrl in your browser when ready (use -NoBrowser to disable)..."
    try {
      $null = Start-Job -ScriptBlock {
        param($Url)
        for ($i = 0; $i -lt 60; $i++) {
          try {
            $null = Invoke-WebRequest -Uri "$Url/health" -UseBasicParsing -TimeoutSec 2
            Start-Process $Url
            return
          } catch {
            Start-Sleep -Milliseconds 500
          }
        }
      } -ArgumentList $LocalUrl
    } catch {}
  }
  & $PythonBin @CompanionArgs
} finally {
  if ($LlamaProc -and -not $LlamaProc.HasExited) {
    Stop-Process -Id $LlamaProc.Id -Force -ErrorAction SilentlyContinue
  }
}
