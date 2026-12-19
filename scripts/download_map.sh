#!/usr/bin/env bash
set -euo pipefail

# Blackout v2 — Offline Map Pack Downloader
# Downloads street-level OpenStreetMap / Protomaps (.pmtiles) packs into ./maps/
# while you are online so you can carry real street maps off-grid on disk or USB.

KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MAPS_DIR="$KIT_DIR/maps"
mkdir -p "$MAPS_DIR"

usage() {
  cat <<'EOF'
Usage: ./scripts/download_map.sh [options]

Downloads an offline .pmtiles map pack into ./maps/ for Blackout's Maps & Nav tab.
Blackout already includes a built-in offline world map & 110+ places out of the box;
use this script if you also want a street-level regional pack on disk or USB.

Options:
  --url <https://...>   Direct URL to a .pmtiles file (e.g. from https://maps.protomaps.com/builds/)
  --name <filename>     Output filename inside ./maps/ (default: derived from URL)
  --list                List map packs currently stored in ./maps/
  -h, --help            Show this help
EOF
}

URL=""
OUT_NAME=""
LIST_ONLY=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --url) URL="${2:-}"; shift 2 ;;
    --name) OUT_NAME="${2:-}"; shift 2 ;;
    --list) LIST_ONLY=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage; exit 1 ;;
  esac
done

if [[ "$LIST_ONLY" -eq 1 || -z "$URL" ]]; then
  echo "=== Local Offline Map Packs ($MAPS_DIR) ==="
  shopt -s nullglob
  files=("$MAPS_DIR"/*.pmtiles "$MAPS_DIR"/*.mbtiles "$MAPS_DIR"/*.geojson)
  if [[ ${#files[@]} -eq 0 ]]; then
    echo "  (none yet — built-in offline vector world map is always active)"
  else
    for f in "${files[@]}"; do
      sz="$(du -h "$f" | awk '{print $1}')"
      echo "  - $(basename "$f") ($sz)"
    done
  fi
  if [[ -z "$URL" && "$LIST_ONLY" -eq 0 ]]; then
    echo ""
    usage
  fi
  exit 0
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "Error: curl is required to download map packs." >&2
  exit 1
fi

if [[ -z "$OUT_NAME" ]]; then
  OUT_NAME="$(basename "${URL%%\?*}")"
fi
if [[ "$OUT_NAME" != *.pmtiles && "$OUT_NAME" != *.mbtiles && "$OUT_NAME" != *.geojson ]]; then
  OUT_NAME="${OUT_NAME}.pmtiles"
fi

DEST="$MAPS_DIR/$OUT_NAME"
echo "Downloading offline map pack -> $DEST"
curl -fL -C - --progress-bar -o "$DEST.part" "$URL"
mv "$DEST.part" "$DEST"
echo "Saved offline map pack: $DEST"
