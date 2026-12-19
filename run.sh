#!/usr/bin/env bash
set -euo pipefail

# Open AI Kit — Zero-Telemetry Local Runner (macOS / Linux)
# Binds strictly to 127.0.0.1. Never sends telemetry or outbound pings.

KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CATALOG="$KIT_DIR/models/catalog.json"
MODELS_DIR="$KIT_DIR/models"
BIN_DIR="$KIT_DIR/bin"
UI_DIR="$KIT_DIR/ui"

HOST="127.0.0.1"
PORT="8080"
CTX_SIZE="8192"
GPU_LAYERS="99"
THREADS=""
MODEL_ARG=""
OFFLINE=0
DOWNLOAD_ONLY=0
LIST_ONLY=0

usage() {
  cat <<'EOF'
Usage: ./run.sh [options]

Options:
  --model <id|path>   Model ID from models/catalog.json or path to a local .gguf file
  --port <port>       Local port to bind on 127.0.0.1 (default: 8080)
  --ctx <tokens>      Context window size (default: 8192)
  --gpu-layers <n>    Layers to offload to GPU (default: 99; 0 for CPU-only)
  --threads <n>       CPU thread count (default: auto)
  --offline           Strict air-gapped mode (never attempt any network download)
  --download-only     Download & verify runtime + model, then exit without starting server
  --list              List models in catalog.json and local models/*.gguf
  -h, --help          Show this help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --model) MODEL_ARG="$2"; shift 2 ;;
    --port) PORT="$2"; shift 2 ;;
    --ctx) CTX_SIZE="$2"; shift 2 ;;
    --gpu-layers) GPU_LAYERS="$2"; shift 2 ;;
    --threads) THREADS="$2"; shift 2 ;;
    --offline) OFFLINE=1; shift ;;
    --download-only) DOWNLOAD_ONLY=1; shift ;;
    --list) LIST_ONLY=1; shift ;;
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
    print(f"  {i}) [{m['tier']:<11}] {m['id']:<28} {m['size_gb']:>5.2f} GB  {mark}  {m['name']}")

known = {m["filename"] for m in cat["models"]}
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

find_llama_server() {
  if [[ -x "$BIN_DIR/llama-server" ]]; then
    echo "$BIN_DIR/llama-server"
    return 0
  fi
  local found
  found="$(find "$BIN_DIR" -maxdepth 3 -type f -name 'llama-server' -perm -111 2>/dev/null | head -n 1 || true)"
  if [[ -n "$found" ]]; then
    echo "$found"
    return 0
  fi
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
      echo "  Expected: $expected_sha" >&2
      echo "  Actual:   $actual_sha" >&2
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

resolve_and_verify_model() {
  local target="$1"
  if [[ -f "$target" ]]; then
    echo "$target"
    return 0
  fi

  local meta filename url expected_sha size_bytes
  meta="$(python3 - "$CATALOG" "$target" <<'PY'
import json, sys
with open(sys.argv[1], "r", encoding="utf-8") as f:
    models = json.load(f)["models"]
for m in models:
    if m["id"] == sys.argv[2]:
        print(m["filename"])
        print(m["download_url"])
        print(m["sha256"])
        print(m["size_bytes"])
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
  size_bytes="$(echo "$meta" | sed -n '4p')"
  local model_path="$MODELS_DIR/$filename"

  mkdir -p "$MODELS_DIR"
  if [[ ! -f "$model_path" ]]; then
    if [[ "$OFFLINE" -eq 1 ]]; then
      echo "Error: model file $model_path not found and --offline mode is enabled." >&2
      exit 1
    fi
    require_cmd curl
    echo "Downloading $filename ($size_bytes bytes)..." >&2
    curl -fL -C - --progress-bar -o "$model_path.part" "$url"
    mv "$model_path.part" "$model_path"
  fi

  echo "Verifying model SHA-256 for $filename..." >&2
  local actual_sha
  actual_sha="$(sha256_file "$model_path")"
  if [[ "$actual_sha" != "$expected_sha" ]]; then
    echo "FATAL: Model SHA-256 mismatch for $model_path!" >&2
    echo "  Expected: $expected_sha" >&2
    echo "  Actual:   $actual_sha" >&2
    exit 1
  fi
  echo "Model SHA-256 verified OK." >&2
  echo "$model_path"
}

if [[ -z "$MODEL_ARG" ]]; then
  MODEL_ARG="$(select_model_interactive)"
fi

SERVER_BIN="$(ensure_llama_server)"
MODEL_PATH="$(resolve_and_verify_model "$MODEL_ARG")"

if [[ "$DOWNLOAD_ONLY" -eq 1 ]]; then
  echo "Ready (offline): runtime=$SERVER_BIN model=$MODEL_PATH"
  exit 0
fi

# Ensure shared libraries next to llama-server are discoverable on Linux/macOS
SERVER_DIR="$(dirname "$SERVER_BIN")"
export LD_LIBRARY_PATH="${SERVER_DIR}${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export DYLD_LIBRARY_PATH="${SERVER_DIR}${DYLD_LIBRARY_PATH:+:$DYLD_LIBRARY_PATH}"

CMD=(
  "$SERVER_BIN"
  -m "$MODEL_PATH"
  --host "$HOST"
  --port "$PORT"
  -c "$CTX_SIZE"
  -ngl "$GPU_LAYERS"
  --path "$UI_DIR"
)
if [[ -n "$THREADS" ]]; then
  CMD+=(-t "$THREADS")
fi

echo ""
echo "=================================================="
echo " Open AI Kit — Local Offline Server"
echo " Model: $MODEL_PATH"
echo " URL:   http://$HOST:$PORT"
echo " Bind:  $HOST ONLY (zero telemetry / no external calls)"
echo "=================================================="
echo ""

exec "${CMD[@]}"
