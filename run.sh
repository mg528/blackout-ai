#!/usr/bin/env bash
set -euo pipefail

# Blackout v2 (blackout-ai) — Zero-Telemetry Local Runner (macOS / Linux)
# Binds to 127.0.0.1 by default (or 0.0.0.0 with --lan for local Wi-Fi/hotspot sharing).
# Never sends telemetry or outbound pings.

KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CATALOG="$KIT_DIR/models/catalog.json"
MODELS_DIR="$KIT_DIR/models"
BIN_DIR="$KIT_DIR/bin"
UI_DIR="$KIT_DIR/ui"
WORKSPACE_DIR="$KIT_DIR/workspace"
MAPS_DIR="$KIT_DIR/maps"
COMPANION="$KIT_DIR/scripts/blackout_server.py"

PORT="8080"
CTX_SIZE="8192"
GPU_LAYERS="99"
THREADS=""
MODEL_ARG=""
OFFLINE=0
DOWNLOAD_ONLY=0
LIST_ONLY=0
OPEN_BROWSER=1
LAN_MODE=0

usage() {
  cat <<'EOF'
Usage: ./run.sh [options]

Options:
  --model <id|path>   Model ID from models/catalog.json or path to a local .gguf file
  --port <port>       Port for Blackout UI & API (default: 8080; llama-server uses port+1)
  --lan               Share Blackout over your local Wi-Fi / phone hotspot (0.0.0.0) + QR code
  --ctx <tokens>      Context window size (default: 8192)
  --gpu-layers <n>    Layers to offload to GPU (default: 99; 0 for CPU-only)
  --threads <n>       CPU thread count (default: auto)
  --offline           Strict air-gapped mode (never attempt any network download)
  --download-only     Download & verify runtime + model, then exit without starting server
  --no-browser        Do not auto-open the chat UI in the default browser
  --list              List models in catalog.json and local models/*.gguf
  -h, --help          Show this help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --model|--port|--ctx|--gpu-layers|--threads)
      if [[ $# -lt 2 || -z "$2" ]]; then echo "Error: $1 requires a value." >&2; exit 1; fi
      case "$1" in
        --model) MODEL_ARG="$2" ;;
        --port) PORT="$2" ;;
        --ctx) CTX_SIZE="$2" ;;
        --gpu-layers) GPU_LAYERS="$2" ;;
        --threads) THREADS="$2" ;;
      esac
      shift 2 ;;
    --lan) LAN_MODE=1; shift ;;
    --offline) OFFLINE=1; shift ;;
    --download-only) DOWNLOAD_ONLY=1; shift ;;
    --list) LIST_ONLY=1; shift ;;
    --no-browser) OPEN_BROWSER=0; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage; exit 1 ;;
  esac
done

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Error: required command '$1' not found." >&2
    exit 1
  fi
}

require_cmd python3

sha256_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print $1}'
  else
    python3 -c 'import hashlib,sys; h=hashlib.sha256(); f=open(sys.argv[1],"rb"); [h.update(c) for c in iter(lambda:f.read(1<<20),b"")]; print(h.hexdigest())' "$1"
  fi
}

list_models() {
  python3 - "$CATALOG" "$MODELS_DIR" <<'PY'
import json, os, sys
catalog_path, models_dir = sys.argv[1], sys.argv[2]
with open(catalog_path, "r", encoding="utf-8") as f:
    cat = json.load(f)

print("=== Catalog Models ===")
for i, m in enumerate(cat["models"], 1):
    local = os.path.isfile(os.path.join(models_dir, m["filename"]))
    mark = "[LOCAL]" if local else "[DOWNLOAD]"
    vis = " [VISION]" if m.get("vision") else ""
    print(f"  {i:2d}) [{m['tier']:<11}] {m['id']:<28} {m['size_gb']:>5.2f} GB  {mark:<10} {m['name']}{vis}")

known = {m["filename"] for m in cat["models"]} | {m["mmproj_filename"] for m in cat["models"] if m.get("mmproj_filename")}
extras = sorted(f for f in os.listdir(models_dir) if f.endswith(".gguf") and f not in known) if os.path.isdir(models_dir) else []
if extras:
    print("\n=== Custom Local GGUFs ===")
    for x in extras:
        print(f"  - {os.path.join(models_dir, x)}")
PY
}

if [[ "$LIST_ONLY" -eq 1 ]]; then
  list_models
  exit 0
fi

binary_matches_host() {
  local f="$1" os arch hdr
  os="$(uname -s)"
  arch="$(uname -m)"
  hdr="$(od -An -tx1 -N20 "$f" 2>/dev/null | tr -d ' \n')"
  [[ ${#hdr} -ge 40 ]] || return 1
  local magic="${hdr:0:8}"
  case "$os" in
    Linux)
      [[ "$magic" == "7f454c46" ]] || return 1
      local mach="${hdr:36:4}"
      case "$arch" in
        x86_64) [[ "$mach" == "3e00" ]] ;;
        aarch64|arm64) [[ "$mach" == "b700" ]] ;;
        *) return 0 ;;
      esac
      ;;
    Darwin)
      local cpu="${hdr:8:8}"
      case "$magic" in
        cffaedfe)
          case "$arch" in
            arm64) [[ "$cpu" == "0c000001" ]] ;;
            x86_64) [[ "$cpu" == "07000001" ]] ;;
            *) return 0 ;;
          esac
          ;;
        cafebabe|bebafeca|cafebabf|bfbafeca) return 0 ;;
        *) return 1 ;;
      esac
      ;;
    *) return 0 ;;
  esac
}

find_llama_server() {
  local c
  if [[ -f "$BIN_DIR/llama-server" ]] && binary_matches_host "$BIN_DIR/llama-server"; then
    chmod +x "$BIN_DIR/llama-server" 2>/dev/null || true
    echo "$BIN_DIR/llama-server"
    return 0
  fi
  while IFS= read -r c; do
    [[ -n "$c" ]] || continue
    if binary_matches_host "$c"; then
      chmod +x "$c" 2>/dev/null || true
      echo "$c"
      return 0
    fi
  done < <(find "$BIN_DIR" -maxdepth 4 -type f -name 'llama-server' 2>/dev/null | LC_ALL=C sort)
  if command -v llama-server >/dev/null 2>&1; then
    command -v llama-server
    return 0
  fi
  return 1
}

ensure_llama_server() {
  local server_bin
  if server_bin="$(find_llama_server)"; then
    echo "$server_bin"
    return 0
  fi

  if [[ "$OFFLINE" -eq 1 ]]; then
    echo "Error: llama-server not found in $BIN_DIR and --offline mode is enabled." >&2
    exit 1
  fi

  require_cmd curl
  require_cmd tar

  local os arch asset
  os="$(uname -s)"
  arch="$(uname -m)"
  case "$os:$arch" in
    Darwin:arm64) asset="llama-b13525-bin-macos-arm64.tar.gz" ;;
    Linux:x86_64) asset="llama-b13525-bin-ubuntu-x64.tar.gz" ;;
    Linux:aarch64|Linux:arm64) asset="llama-b13525-bin-ubuntu-arm64.tar.gz" ;;
    *)
      echo "Error: unsupported OS/arch ($os/$arch). Place a compiled llama-server binary in $BIN_DIR/." >&2
      exit 1
      ;;
  esac

  local info url expected_sha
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

  mkdir -p "$BIN_DIR"
  local archive="$BIN_DIR/$asset"
  echo "Downloading llama.cpp runtime ($asset)..." >&2
  curl -fL --progress-bar -o "$archive" "$url"

  if [[ -n "$expected_sha" ]]; then
    echo "Verifying runtime SHA-256..." >&2
    local actual_sha
    actual_sha="$(sha256_file "$archive")"
    if [[ "$actual_sha" != "$expected_sha" ]]; then
      echo "FATAL: Runtime SHA-256 mismatch!" >&2
      rm -f "$archive"
      exit 1
    fi
    echo "Runtime SHA-256 verified OK." >&2
  fi

  tar -xzf "$archive" -C "$BIN_DIR"
  rm -f "$archive"

  if server_bin="$(find_llama_server)"; then
    chmod +x "$server_bin"
    echo "$server_bin"
    return 0
  fi

  echo "Error: extracted archive did not contain llama-server." >&2
  exit 1
}

select_model_interactive() {
  list_models >&2
  echo "" >&2
  read -r -p "Select model number (or enter path to a .gguf file): " choice
  if [[ -f "$choice" ]]; then
    echo "$choice"
    return 0
  fi
  python3 - "$CATALOG" "$choice" <<'PY'
import json, sys
with open(sys.argv[1], "r", encoding="utf-8") as f:
    models = json.load(f)["models"]
try:
    idx = int(sys.argv[2]) - 1
    if 0 <= idx < len(models):
        print(models[idx]["id"])
        sys.exit(0)
except ValueError:
    pass
for m in models:
    if m["id"] == sys.argv[2]:
        print(m["id"])
        sys.exit(0)
sys.exit(1)
PY
}

download_and_verify_file() {
  local dest="$1" url="$2" expected_sha="$3" label="$4"
  mkdir -p "$(dirname "$dest")"
  if [[ ! -f "$dest" ]]; then
    if [[ "$OFFLINE" -eq 1 ]]; then
      echo "Error: $dest not found and --offline mode is enabled." >&2
      exit 1
    fi
    require_cmd curl
    echo "Downloading $label..." >&2
    curl -fL -C - --progress-bar -o "$dest.part" "$url"
    mv "$dest.part" "$dest"
  fi
  echo "Verifying SHA-256 for $label..." >&2
  local actual_sha
  actual_sha="$(sha256_file "$dest")"
  if [[ "$actual_sha" != "$expected_sha" ]]; then
    echo "FATAL: SHA-256 mismatch for $dest!" >&2
    echo "  Expected: $expected_sha" >&2
    echo "  Actual:   $actual_sha" >&2
    mv -f "$dest" "$dest.bad" 2>/dev/null || true
    exit 1
  fi
  echo "Verified SHA-256 OK: $label" >&2
}

resolve_and_verify_model() {
  local target="$1"
  if [[ -f "$target" ]]; then
    printf "%s\n%s\n%s\n%s\n" "$target" "" "$(basename "$target")" "0"
    return 0
  fi

  local meta filename url expected_sha mm_file mm_url mm_sha display_name is_vision
  meta="$(python3 - "$CATALOG" "$target" <<'PY'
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
        print(m.get("name") or m["id"])
        print("1" if m.get("vision") else "0")
        sys.exit(0)
sys.exit(1)
PY
)" || {
    echo "Error: model '$target' not found as a local file or catalog ID." >&2
    exit 1
  }

  filename="$(echo "$meta" | sed -n '1p')"
  url="$(echo "$meta" | sed -n '2p')"
  expected_sha="$(echo "$meta" | sed -n '3p')"
  mm_file="$(echo "$meta" | sed -n '4p')"
  mm_url="$(echo "$meta" | sed -n '5p')"
  mm_sha="$(echo "$meta" | sed -n '6p')"
  display_name="$(echo "$meta" | sed -n '7p')"
  is_vision="$(echo "$meta" | sed -n '8p')"

  local model_path="$MODELS_DIR/$filename"
  download_and_verify_file "$model_path" "$url" "$expected_sha" "$filename"

  local mmproj_path=""
  if [[ -n "$mm_file" && -n "$mm_url" && -n "$mm_sha" ]]; then
    mmproj_path="$MODELS_DIR/$mm_file"
    download_and_verify_file "$mmproj_path" "$mm_url" "$mm_sha" "$mm_file (vision projector)"
  fi

  printf "%s\n%s\n%s\n%s\n" "$model_path" "$mmproj_path" "$display_name" "$is_vision"
}

if [[ -z "$MODEL_ARG" ]]; then
  MODEL_ARG="$(select_model_interactive)"
fi

SERVER_BIN="$(ensure_llama_server)"
MODEL_INFO="$(resolve_and_verify_model "$MODEL_ARG")"
MODEL_PATH="$(echo "$MODEL_INFO" | sed -n '1p')"
MMPROJ_PATH="$(echo "$MODEL_INFO" | sed -n '2p')"
MODEL_DISPLAY="$(echo "$MODEL_INFO" | sed -n '3p')"
IS_VISION="$(echo "$MODEL_INFO" | sed -n '4p')"

if [[ "$DOWNLOAD_ONLY" -eq 1 ]]; then
  echo "Ready (offline): runtime=$SERVER_BIN model=$MODEL_PATH mmproj=${MMPROJ_PATH:-none}"
  exit 0
fi

LLAMA_PORT=$((PORT + 1))
mkdir -p "$WORKSPACE_DIR" "$MAPS_DIR"

LLAMA_ARGS=(-m "$MODEL_PATH" --host "127.0.0.1" --port "$LLAMA_PORT" -c "$CTX_SIZE" -ngl "$GPU_LAYERS")
if [[ -n "$MMPROJ_PATH" ]]; then
  LLAMA_ARGS+=(--mmproj "$MMPROJ_PATH")
fi
if [[ -n "$THREADS" ]]; then
  LLAMA_ARGS+=(-t "$THREADS")
fi

COMPANION_ARGS=(--port "$PORT" --llama-url "http://127.0.0.1:$LLAMA_PORT" --ui-dir "$UI_DIR" --workspace-dir "$WORKSPACE_DIR" --maps-dir "$MAPS_DIR" --model-name "$MODEL_DISPLAY")
if [[ "$IS_VISION" == "1" ]]; then
  COMPANION_ARGS+=(--vision)
fi
if [[ "$LAN_MODE" -eq 1 ]]; then
  COMPANION_ARGS+=(--lan)
fi

LAN_IP="$(python3 "$COMPANION" --lan-ip 2>/dev/null || echo 127.0.0.1)"
LOCAL_URL="http://127.0.0.1:$PORT"
LAN_URL="http://$LAN_IP:$PORT"

echo ""
echo "=================================================="
echo " Blackout v2 — Free, unrestricted offline AI"
echo " Model:     $MODEL_DISPLAY"
if [[ "$IS_VISION" == "1" ]]; then
  echo " Vision:    ENABLED (drop photos into chat)"
fi
echo " Local URL: $LOCAL_URL"
if [[ "$LAN_MODE" -eq 1 ]]; then
  echo " Wi-Fi URL: $LAN_URL  (LAN / Hotspot mode)"
else
  echo " Bind:      127.0.0.1 ONLY (add --lan to share on Wi-Fi)"
fi
echo "=================================================="
if [[ "$LAN_MODE" -eq 1 ]]; then
  echo ""
  echo "Scan from any phone on the same Wi-Fi or hotspot:"
  python3 "$COMPANION" --qr "$LAN_URL" || true
fi
echo ""

LLAMA_PID=""
COMPANION_PID=""
cleanup() {
  [[ -n "$COMPANION_PID" ]] && kill "$COMPANION_PID" 2>/dev/null || true
  [[ -n "$LLAMA_PID" ]] && kill "$LLAMA_PID" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

"$SERVER_BIN" "${LLAMA_ARGS[@]}" &
LLAMA_PID=$!

python3 "$COMPANION" "${COMPANION_ARGS[@]}" &
COMPANION_PID=$!

open_browser_when_ready() {
  local url="$1"
  local i
  for i in $(seq 1 60); do
    if curl -fsS --max-time 2 "$url/health" >/dev/null 2>&1; then
      if command -v open >/dev/null 2>&1; then
        open "$url" >/dev/null 2>&1 || true
      elif command -v xdg-open >/dev/null 2>&1; then
        xdg-open "$url" >/dev/null 2>&1 || true
      elif command -v wslview >/dev/null 2>&1; then
        wslview "$url" >/dev/null 2>&1 || true
      fi
      return 0
    fi
    sleep 0.5
  done
}

if [[ "$OPEN_BROWSER" -eq 1 ]]; then
  echo " Opening $LOCAL_URL in your browser when ready (use --no-browser to disable)..."
  open_browser_when_ready "$LOCAL_URL" &
fi

wait "$COMPANION_PID" "$LLAMA_PID"
