#!/usr/bin/env bash
set -euo pipefail

# Blackout (blackout-ai) — Offline USB / microSD "Sneakernet" Bundle Builder
# Assembles a completely air-gapped folder containing:
#   - Kit scripts, UI, catalog, public key, and MANIFEST.sha256 + signature
#   - Verified llama.cpp runtime binary (macOS, Linux, and/or Windows)
#   - One or more SHA-256 verified GGUF models
# Copy the resulting folder onto a USB drive or microSD card and run with --offline.

KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CATALOG="$KIT_DIR/models/catalog.json"

OUT_DIR=""
MODELS=()
PLATFORMS=("current")

usage() {
  cat <<'EOF'
Usage: ./scripts/build_offline_bundle.sh --out <dir> --model <id> [--model <id> ...] [--platform <plat>]

Platforms (repeatable):
  current      Current OS/arch (default)
  macos-arm64  macOS Apple Silicon
  linux-x64    Linux x86_64
  linux-arm64  Linux ARM64
  win-x64      Windows x86_64 CPU
  win-vulkan   Windows x86_64 Vulkan GPU
  all          Bundle macOS arm64 + Linux x64 + Windows x64

Example:
  ./scripts/build_offline_bundle.sh \
    --out /Volumes/USB_DRIVE/blackout-offline \
    --model dolphin3-llama3.2-3b \
    --model qwen3.5-9b-abliterated \
    --platform all
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --out) OUT_DIR="$2"; shift 2 ;;
    --model) MODELS+=("$2"); shift 2 ;;
    --platform)
      if [[ "${PLATFORMS[0]}" == "current" ]]; then PLATFORMS=(); fi
      PLATFORMS+=("$2")
      shift 2
      ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage; exit 1 ;;
  esac
done

if [[ -z "$OUT_DIR" || ${#MODELS[@]} -eq 0 ]]; then
  usage >&2
  exit 1
fi

sha256_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print $1}'
  else
    python3 -c 'import hashlib,sys; h=hashlib.sha256(); f=open(sys.argv[1],"rb"); [h.update(c) for c in iter(lambda:f.read(1<<20),b"")]; print(h.hexdigest())' "$1"
  fi
}

mkdir -p "$OUT_DIR/bin" "$OUT_DIR/models" "$OUT_DIR/ui" "$OUT_DIR/scripts" "$OUT_DIR/keys"

# 1. Copy kit files (excluding private keys or prior downloads)
cp "$KIT_DIR/README.md" "$KIT_DIR/MODELS.md" "$KIT_DIR/run.sh" "$KIT_DIR/run.ps1" "$OUT_DIR/"
# .gitignore is listed in the signed MANIFEST.sha256, so it must ship with the bundle
if [[ -f "$KIT_DIR/.gitignore" ]]; then cp "$KIT_DIR/.gitignore" "$OUT_DIR/"; fi
cp "$KIT_DIR/MANIFEST.sha256" "$KIT_DIR/MANIFEST.sha256.sig" "$OUT_DIR/" 2>/dev/null || true
cp "$KIT_DIR/models/catalog.json" "$OUT_DIR/models/"
cp "$KIT_DIR/ui/index.html" "$OUT_DIR/ui/"
cp "$KIT_DIR/scripts/"*.py "$KIT_DIR/scripts/"*.sh "$OUT_DIR/scripts/"
cp "$KIT_DIR/keys/"*.pub "$OUT_DIR/keys/" 2>/dev/null || true
chmod +x "$OUT_DIR/run.sh" "$OUT_DIR/scripts/build_offline_bundle.sh"

# 2. Resolve platform list
RESOLVED_ASSETS=()
add_platform_asset() {
  case "$1" in
    current)
      local os arch
      os="$(uname -s)"; arch="$(uname -m)"
      case "$os:$arch" in
        Darwin:arm64) RESOLVED_ASSETS+=("llama-b13525-bin-macos-arm64.tar.gz") ;;
        Linux:x86_64) RESOLVED_ASSETS+=("llama-b13525-bin-ubuntu-x64.tar.gz") ;;
        Linux:aarch64|Linux:arm64) RESOLVED_ASSETS+=("llama-b13525-bin-ubuntu-arm64.tar.gz") ;;
        *) echo "Unsupported current OS/arch: $os/$arch" >&2; exit 1 ;;
      esac
      ;;
    macos-arm64) RESOLVED_ASSETS+=("llama-b13525-bin-macos-arm64.tar.gz") ;;
    linux-x64)   RESOLVED_ASSETS+=("llama-b13525-bin-ubuntu-x64.tar.gz") ;;
    linux-arm64) RESOLVED_ASSETS+=("llama-b13525-bin-ubuntu-arm64.tar.gz") ;;
    win-x64)     RESOLVED_ASSETS+=("llama-b13525-bin-win-cpu-x64.zip") ;;
    win-vulkan)  RESOLVED_ASSETS+=("llama-b13525-bin-win-vulkan-x64.zip") ;;
    all)
      RESOLVED_ASSETS+=(
        "llama-b13525-bin-macos-arm64.tar.gz"
        "llama-b13525-bin-ubuntu-x64.tar.gz"
        "llama-b13525-bin-win-cpu-x64.zip"
      )
      ;;
    *) echo "Unknown platform: $1" >&2; exit 1 ;;
  esac
}

for p in "${PLATFORMS[@]}"; do
  add_platform_asset "$p"
done

# 3. Download & verify runtime binaries
for asset in "${RESOLVED_ASSETS[@]}"; do
  info="$(python3 - "$CATALOG" "$asset" <<'PY'
import json, sys
with open(sys.argv[1], "r", encoding="utf-8") as f:
    cat = json.load(f)
a = cat["llama_cpp"]["assets"][sys.argv[2]]
print(a["url"])
print(a.get("sha256") or "")
PY
)"
  url="$(echo "$info" | sed -n '1p')"
  expected_sha="$(echo "$info" | sed -n '2p')"
  target_dir="$OUT_DIR/bin/${asset%.tar.gz}"
  target_dir="${target_dir%.zip}"
  mkdir -p "$target_dir"
  archive="$OUT_DIR/bin/$asset"

  echo "Fetching runtime $asset..."
  curl -fL --progress-bar -o "$archive" "$url"
  if [[ -n "$expected_sha" ]]; then
    actual_sha="$(sha256_file "$archive")"
    if [[ "$actual_sha" != "$expected_sha" ]]; then
      echo "FATAL: Runtime SHA-256 mismatch for $asset!" >&2
      rm -f "$archive"
      exit 1
    fi
    echo "Verified runtime SHA-256 OK."
  fi

  if [[ "$asset" == *.tar.gz ]]; then
    tar -xzf "$archive" -C "$target_dir"
  else
    python3 -c 'import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])' "$archive" "$target_dir"
  fi
  rm -f "$archive"
done

# 4. Download & verify selected GGUF model(s)
for mid in "${MODELS[@]}"; do
  meta="$(python3 - "$CATALOG" "$mid" <<'PY'
import json, sys
with open(sys.argv[1], "r", encoding="utf-8") as f:
    models = json.load(f)["models"]
for m in models:
    if m["id"] == sys.argv[2]:
        print(m["filename"])
        print(m["download_url"])
        print(m["sha256"])
        print(m.get("mmproj_filename") or "")
        print(m.get("mmproj_url") or "")
        print(m.get("mmproj_sha256") or "")
        sys.exit(0)
sys.exit(1)
PY
)" || { echo "Unknown model ID: $mid" >&2; exit 1; }

  filename="$(echo "$meta" | sed -n '1p')"
  url="$(echo "$meta" | sed -n '2p')"
  expected_sha="$(echo "$meta" | sed -n '3p')"
  dest="$OUT_DIR/models/$filename"

  if [[ -f "$KIT_DIR/models/$filename" ]]; then
    echo "Copying cached local model $filename..."
    cp "$KIT_DIR/models/$filename" "$dest"
  else
    echo "Downloading model $filename..."
    curl -fL -C - --progress-bar -o "$dest.part" "$url"
    mv "$dest.part" "$dest"
  fi

  echo "Verifying SHA-256 for $filename..."
  actual_sha="$(sha256_file "$dest")"
  if [[ "$actual_sha" != "$expected_sha" ]]; then
    echo "FATAL: Model SHA-256 mismatch for $filename!" >&2
    rm -f "$dest"
    exit 1
  fi
  echo "Verified model SHA-256 OK."

  mm_file="$(echo "$meta" | sed -n '4p')"
  mm_url="$(echo "$meta" | sed -n '5p')"
  mm_sha="$(echo "$meta" | sed -n '6p')"
  if [[ -n "$mm_file" && -n "$mm_url" && -n "$mm_sha" ]]; then
    mm_dest="$OUT_DIR/models/$mm_file"
    if [[ -f "$KIT_DIR/models/$mm_file" ]]; then
      cp "$KIT_DIR/models/$mm_file" "$mm_dest"
    else
      echo "Downloading vision projector $mm_file..."
      curl -fL -C - --progress-bar -o "$mm_dest.part" "$mm_url"
      mv "$mm_dest.part" "$mm_dest"
    fi
    actual_mm="$(sha256_file "$mm_dest")"
    if [[ "$actual_mm" != "$mm_sha" ]]; then
      echo "FATAL: Vision projector SHA-256 mismatch for $mm_file!" >&2
      rm -f "$mm_dest"
      exit 1
    fi
    echo "Verified vision projector SHA-256 OK."
  fi
done

# 5. Verify final bundle integrity
python3 "$OUT_DIR/scripts/verify.py" --kit-dir "$OUT_DIR"

echo ""
echo "Offline bundle ready at: $OUT_DIR"
echo "Copy this folder to a USB drive or microSD card and run:"
echo "  macOS/Linux: ./run.sh --offline --model ${MODELS[0]}"
echo "  Windows:     .\run.ps1 -Offline -Model ${MODELS[0]}"
