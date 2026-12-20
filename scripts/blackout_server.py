#!/usr/bin/env python3
"""
Blackout v3 (blackout-ai) — Zero-Dependency Local Companion Server.
Pure Python 3 standard library. Zero external packages, zero telemetry, zero cloud calls.

Serves ui/index.html, proxies /v1/* and /health (with full SSE streaming) to llama-server,
and provides local-only endpoints for:
  - Private File Brain (/api/files/extract)
  - Sandboxed workspace/ tools (/api/tools/execute) including scaffold_app
  - Live App Preview (/preview/<name>/... and /api/preview/list)
  - Local Offline Road Routing (/api/route -> optional OSRM/Valhalla or great-circle fallback)
  - USB GPS via gpsd (/api/gps)
  - Offline Maps discovery (/api/maps/list)
  - Optional local voice via whisper-cli / piper (/api/voice/transcribe, /api/voice/speak)
  - LAN / Hotspot mode + terminal QR code (--lan, --qr)
"""

import argparse
import base64
import csv
import email.parser
import email.policy
import glob as _glob
import http.client
import json
import queue
import math
import mimetypes
import os
import re
import shutil
import socket
import statistics
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Optional

KIT_VERSION = "3.0.0"

_SCRIPT_DIR = str(Path(__file__).resolve().parent)
if _SCRIPT_DIR not in sys.path:
    sys.path.insert(0, _SCRIPT_DIR)
from blackout_db import BlackoutDB
MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 MB
TOOL_TIMEOUT_SEC = 10

SUPPORTED_TEXT_EXTS = {
    ".txt", ".md", ".markdown", ".csv", ".tsv", ".json", ".py", ".js", ".ts",
    ".jsx", ".tsx", ".html", ".htm", ".xml", ".css", ".log", ".yaml", ".yml",
    ".toml", ".ini", ".cfg", ".conf", ".sh", ".bash", ".zsh", ".ps1", ".sql",
    ".c", ".cpp", ".h", ".hpp", ".rs", ".go", ".java", ".rb", ".php", ".env",
}

SAFE_APP_NAME_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$")


# ---------------------------------------------------------------------------
# Pure-Python Compact QR Code Generator (Versions 1-4, Byte mode, ECC Level L)
# ---------------------------------------------------------------------------
_QR_VERSIONS = [
    (1, 21, 19, 7, []),
    (2, 25, 34, 10, [6, 18]),
    (3, 29, 55, 15, [6, 22]),
    (4, 33, 80, 20, [6, 26]),
]

_GF_EXP = [0] * 512
_GF_LOG = [0] * 256
_x = 1
for _i in range(255):
    _GF_EXP[_i] = _x
    _GF_LOG[_x] = _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
for _i in range(255, 512):
    _GF_EXP[_i] = _GF_EXP[_i - 255]


def _gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return _GF_EXP[_GF_LOG[a] + _GF_LOG[b]]


def _rs_gen_poly(degree: int) -> list[int]:
    poly = [1]
    for i in range(degree):
        next_poly = [0] * (len(poly) + 1)
        factor = _GF_EXP[i]
        for j, c in enumerate(poly):
            next_poly[j] ^= c
            next_poly[j + 1] ^= _gf_mul(c, factor)
        poly = next_poly
    return poly


def _rs_encode(data: list[int], ec_count: int) -> list[int]:
    gen = _rs_gen_poly(ec_count)
    res = list(data) + [0] * ec_count
    for i in range(len(data)):
        coef = res[i]
        if coef != 0:
            for j in range(1, len(gen)):
                res[i + j] ^= _gf_mul(gen[j], coef)
    return res[len(data):]


def make_qr_matrix(text: str) -> list[list[bool]]:
    raw = text.encode("utf-8")
    chosen = None
    for ver, size, data_cw, ec_cw, align in _QR_VERSIONS:
        if len(raw) + 2 <= data_cw:
            chosen = (ver, size, data_cw, ec_cw, align)
            break
    if chosen is None:
        raw = raw[:78]
        chosen = _QR_VERSIONS[-1]

    ver, size, data_cw, ec_cw, align = chosen
    bits: list[int] = []

    def add_bits(val: int, length: int) -> None:
        for b in range(length - 1, -1, -1):
            bits.append((val >> b) & 1)

    add_bits(0b0100, 4)  # Byte mode
    add_bits(len(raw), 8)
    for byte in raw:
        add_bits(byte, 8)
    max_bits = data_cw * 8
    add_bits(0, min(4, max_bits - len(bits)))
    while len(bits) % 8 != 0:
        bits.append(0)

    codewords = []
    for i in range(0, len(bits), 8):
        b = 0
        for j in range(8):
            b = (b << 1) | bits[i + j]
        codewords.append(b)

    pad_bytes = [0xEC, 0x11]
    idx = 0
    while len(codewords) < data_cw:
        codewords.append(pad_bytes[idx % 2])
        idx += 1

    all_cw = codewords + _rs_encode(codewords, ec_cw)
    mat: list[list[Optional[bool]]] = [[None] * size for _ in range(size)]
    is_func: list[list[bool]] = [[False] * size for _ in range(size)]

    def set_func(r: int, c: int, val: bool) -> None:
        if 0 <= r < size and 0 <= c < size:
            mat[r][c] = val
            is_func[r][c] = True

    def draw_finder(r0: int, c0: int) -> None:
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = r0 + dr, c0 + dc
                if 0 <= r < size and 0 <= c < size:
                    in_outer = 0 <= dr <= 6 and 0 <= dc <= 6
                    on_border = dr in (0, 6) or dc in (0, 6)
                    in_center = 2 <= dr <= 4 and 2 <= dc <= 4
                    set_func(r, c, in_outer and (on_border or in_center))

    draw_finder(0, 0)
    draw_finder(0, size - 7)
    draw_finder(size - 7, 0)

    for i in range(8, size - 8):
        set_func(6, i, i % 2 == 0)
        set_func(i, 6, i % 2 == 0)

    for r0 in align:
        for c0 in align:
            if is_func[r0][c0]:
                continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    set_func(r0 + dr, c0 + dc, max(abs(dr), abs(dc)) != 1)

    for i in range(9):
        if i != 6:
            set_func(8, i, False)
            set_func(i, 8, False)
    for i in range(8):
        set_func(8, size - 1 - i, False)
        set_func(size - 1 - i, 8, False)
    set_func(size - 8, 8, True)

    data_bits = []
    for cw in all_cw:
        for b in range(7, -1, -1):
            data_bits.append((cw >> b) & 1)

    bit_idx = 0
    up = True
    col = size - 1
    while col > 0:
        if col == 6:
            col -= 1
        rows = range(size - 1, -1, -1) if up else range(size)
        for row in rows:
            for dc in (0, -1):
                c = col + dc
                if not is_func[row][c]:
                    bit = bool(data_bits[bit_idx]) if bit_idx < len(data_bits) else False
                    bit_idx += 1
                    if (row + c) % 2 == 0:
                        bit = not bit
                    mat[row][c] = bit
        up = not up
        col -= 2

    fmt = 0x77C4  # ECC Level L + Mask 0
    fmt_bits = [(fmt >> i) & 1 for i in range(14, -1, -1)]
    coords_a = [
        (8, 0), (8, 1), (8, 2), (8, 3), (8, 4), (8, 5), (8, 7), (8, 8),
        (7, 8), (5, 8), (4, 8), (3, 8), (2, 8), (1, 8), (0, 8),
    ]
    coords_b = [
        (size - 1, 8), (size - 2, 8), (size - 3, 8), (size - 4, 8),
        (size - 5, 8), (size - 6, 8), (size - 7, 8),
        (8, size - 8), (8, size - 7), (8, size - 6), (8, size - 5),
        (8, size - 4), (8, size - 3), (8, size - 2), (8, size - 1),
    ]
    for (r, c), bit in zip(coords_a, fmt_bits):
        mat[r][c] = bool(bit)
    for (r, c), bit in zip(coords_b, fmt_bits):
        mat[r][c] = bool(bit)

    return [[bool(cell) for cell in row] for row in mat]


def render_qr_terminal(text: str) -> str:
    mat = make_qr_matrix(text)
    border = 2
    size = len(mat)
    padded = [[False] * (size + 2 * border) for _ in range(border)]
    for row in mat:
        padded.append([False] * border + row + [False] * border)
    padded.extend([[False] * (size + 2 * border) for _ in range(border)])

    lines = []
    for r in range(0, len(padded), 2):
        top = padded[r]
        bot = padded[r + 1] if r + 1 < len(padded) else [False] * len(top)
        line = []
        for t, b in zip(top, bot):
            tw, bw = not t, not b
            if tw and bw:
                line.append("█")
            elif tw and not bw:
                line.append("▀")
            elif not tw and bw:
                line.append("▄")
            else:
                line.append(" ")
        lines.append("".join(line))
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Helpers: LAN IP, PDF Extraction, Chunking, Sandbox, Routing, GPSD, Maps
# ---------------------------------------------------------------------------
def detect_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.2)
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        s.close()
        if ip and not ip.startswith("127."):
            return ip
    except Exception:
        pass
    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127."):
                return ip
    except Exception:
        pass
    return "127.0.0.1"


def extract_pdf_pure_python(data: bytes) -> str:
    chunks: list[str] = []

    def pull_text_ops(stream_bytes: bytes) -> None:
        text = stream_bytes.decode("latin-1", errors="ignore")
        for m in re.finditer(r"\(([^()\\]*(?:\\.[^()\\]*)*)\)", text):
            s = m.group(1)
            s = s.replace(r"\n", "\n").replace(r"\r", "\r").replace(r"\t", "\t")
            s = s.replace(r"\(", "(").replace(r"\)", ")").replace(r"\\", "\\")
            if len(s.strip()) >= 2:
                chunks.append(s)

    for m in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", data, re.DOTALL):
        raw_stream = m.group(1)
        try:
            pull_text_ops(zlib.decompress(raw_stream))
        except Exception:
            pull_text_ops(raw_stream)

    if not chunks:
        pull_text_ops(data)

    return re.sub(r"\s+", " ", " ".join(chunks)).strip()


def extract_file_text(filename: str, data: bytes) -> str:
    ext = Path(filename).suffix.lower()
    if ext == ".pdf":
        if shutil.which("pdftotext"):
            with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp:
                tmp.write(data)
                tmp_path = tmp.name
            try:
                proc = subprocess.run(
                    ["pdftotext", "-layout", tmp_path, "-"],
                    capture_output=True,
                    timeout=15,
                )
                if proc.returncode == 0 and proc.stdout.strip():
                    return proc.stdout.decode("utf-8", errors="replace")
            except Exception:
                pass
            finally:
                try:
                    os.unlink(tmp_path)
                except OSError:
                    pass
        extracted = extract_pdf_pure_python(data)
        if not extracted:
            return "(Could not extract text from this PDF — it may be a scanned image. Try dropping a photo of the page with a Vision model!)"
        return extracted

    if ext in SUPPORTED_TEXT_EXTS or ext == "":
        return data.decode("utf-8", errors="replace")

    if b"\x00" in data[:4096]:
        raise ValueError(f"Unsupported binary file type '{ext}'. Supported documents: .pdf, .txt, .md, .csv, .json, and code files.")
    return data.decode("utf-8", errors="replace")


def chunk_text(text: str, chunk_size: int = 1200, overlap: int = 150) -> list[dict[str, Any]]:
    cleaned = text.replace("\r\n", "\n").strip()
    if not cleaned:
        return []
    chunks = []
    start = 0
    idx = 0
    n = len(cleaned)
    while start < n:
        end = min(n, start + chunk_size)
        if end < n:
            nl = cleaned.rfind("\n", start + chunk_size // 2, end)
            if nl != -1:
                end = nl + 1
        piece = cleaned[start:end].strip()
        if piece:
            chunks.append({"index": idx, "text": piece})
            idx += 1
        if end >= n:
            break
        start = max(end - overlap, start + 1)
    return chunks


def resolve_sandbox_path(workspace_dir: Path, rel_path: str) -> Path:
    ws_root = workspace_dir.resolve()
    ws_root.mkdir(parents=True, exist_ok=True)
    if not rel_path or rel_path.strip() in (".", "./"):
        return ws_root
    if "\x00" in rel_path or os.path.isabs(rel_path) or rel_path.startswith("~"):
        raise PermissionError("Access denied: path must be relative to workspace/.")
    candidate = (ws_root / rel_path).resolve()
    try:
        candidate.relative_to(ws_root)
    except ValueError:
        raise PermissionError("Access denied: path escapes workspace/ directory.")
    return candidate


def list_preview_apps(workspace_dir: Path) -> list[dict[str, Any]]:
    ws_root = workspace_dir.resolve()
    if not ws_root.is_dir():
        return []
    apps = []
    for entry in sorted(ws_root.iterdir(), key=lambda p: p.name.lower()):
        if entry.is_dir() and SAFE_APP_NAME_RE.match(entry.name) and (entry / "index.html").is_file():
            files = sorted(
                p.relative_to(entry).as_posix()
                for p in entry.rglob("*")
                if p.is_file()
            )
            apps.append({
                "name": entry.name,
                "preview_url": f"/preview/{entry.name}/",
                "file_count": len(files),
                "files": files[:30],
                "updated_at": int((entry / "index.html").stat().st_mtime),
            })
    return apps


def execute_sandbox_tool(workspace_dir: Path, tool: str, args: dict[str, Any]) -> dict[str, Any]:
    ws_root = workspace_dir.resolve()
    ws_root.mkdir(parents=True, exist_ok=True)

    if tool == "list_files":
        rel = str(args.get("path", "") or "")
        target = resolve_sandbox_path(ws_root, rel)
        if not target.exists():
            return {"ok": False, "error": f"Path not found in workspace/: {rel}"}
        if not target.is_dir():
            return {"ok": False, "error": f"Not a directory: {rel}"}
        entries = []
        for entry in sorted(target.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower())):
            rel_entry = entry.relative_to(ws_root).as_posix()
            entries.append({
                "name": rel_entry,
                "type": "dir" if entry.is_dir() else "file",
                "size_bytes": entry.stat().st_size if entry.is_file() else 0,
            })
        return {"ok": True, "tool": tool, "path": rel or ".", "entries": entries, "count": len(entries)}

    if tool == "read_file":
        rel = str(args.get("path", "") or "")
        if not rel:
            return {"ok": False, "error": "Missing required argument: path"}
        target = resolve_sandbox_path(ws_root, rel)
        if not target.is_file():
            return {"ok": False, "error": f"File not found in workspace/: {rel}"}
        max_chars = int(args.get("max_chars", 32000))
        content = target.read_text(encoding="utf-8", errors="replace")
        return {
            "ok": True,
            "tool": tool,
            "path": target.relative_to(ws_root).as_posix(),
            "content": content[:max_chars],
            "truncated": len(content) > max_chars,
            "total_chars": len(content),
        }

    if tool == "write_file":
        rel = str(args.get("path", "") or "")
        if not rel:
            return {"ok": False, "error": "Missing required argument: path"}
        content = str(args.get("content", ""))
        target = resolve_sandbox_path(ws_root, rel)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.parent.resolve().relative_to(ws_root)
        target.write_text(content, encoding="utf-8")
        return {
            "ok": True,
            "tool": tool,
            "path": target.relative_to(ws_root).as_posix(),
            "bytes_written": len(content.encode("utf-8")),
        }

    if tool == "scaffold_app":
        name = str(args.get("name", "") or "").strip()
        if not SAFE_APP_NAME_RE.match(name):
            raise PermissionError("Invalid app name: use only letters, numbers, hyphens, or underscores (no slashes or '..').")
        files = args.get("files")
        if not isinstance(files, dict) or not files:
            return {"ok": False, "error": "Missing required argument: files (object mapping filename -> content)."}
        app_root = resolve_sandbox_path(ws_root, name)
        app_root.mkdir(parents=True, exist_ok=True)
        written: list[str] = []
        for rel_file, content in files.items():
            if not isinstance(rel_file, str) or not rel_file.strip():
                raise PermissionError("Invalid file path inside scaffold_app.")
            target = resolve_sandbox_path(app_root, rel_file)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.parent.resolve().relative_to(app_root)
            target.write_text(str(content), encoding="utf-8")
            written.append(target.relative_to(app_root).as_posix())
        return {
            "ok": True,
            "tool": tool,
            "name": name,
            "preview_url": f"/preview/{name}/",
            "files": sorted(written),
        }

    if tool == "run_python":
        code = str(args.get("code", "") or "")
        if not code.strip():
            return {"ok": False, "error": "Missing required argument: code"}
        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".py", dir=str(ws_root), delete=False, encoding="utf-8"
        ) as tmp:
            tmp.write(code)
            script_path = Path(tmp.name)
        try:
            proc = subprocess.run(
                [sys.executable, "-I", str(script_path)],
                cwd=str(ws_root),
                capture_output=True,
                text=True,
                timeout=TOOL_TIMEOUT_SEC,
            )
            return {
                "ok": proc.returncode == 0,
                "tool": tool,
                "exit_code": proc.returncode,
                "stdout": proc.stdout[:16000],
                "stderr": proc.stderr[:8000],
            }
        except subprocess.TimeoutExpired:
            return {"ok": False, "tool": tool, "error": f"Python execution timed out after {TOOL_TIMEOUT_SEC}s."}
        finally:
            try:
                script_path.unlink()
            except OSError:
                pass

    if tool == "analyze_csv":
        rel = str(args.get("path", "") or "")
        if not rel:
            return {"ok": False, "error": "Missing required argument: path"}
        target = resolve_sandbox_path(ws_root, rel)
        if not target.is_file():
            return {"ok": False, "error": f"CSV file not found in workspace/: {rel}"}
        with target.open("r", encoding="utf-8", errors="replace", newline="") as f:
            reader = csv.DictReader(f)
            columns = reader.fieldnames or []
            rows = []
            num_vals: dict[str, list[float]] = {c: [] for c in columns}
            non_empty: dict[str, int] = {c: 0 for c in columns}
            row_count = 0
            for row in reader:
                row_count += 1
                if len(rows) < 5:
                    rows.append(row)
                for c in columns:
                    val = (row.get(c) or "").strip()
                    if val != "":
                        non_empty[c] += 1
                        try:
                            num_vals[c].append(float(val.replace(",", "")))
                        except ValueError:
                            pass
        col_stats = {}
        for c in columns:
            nums = num_vals[c]
            stat: dict[str, Any] = {"non_empty": non_empty[c]}
            if nums:
                stat.update({
                    "numeric_count": len(nums),
                    "min": min(nums),
                    "max": max(nums),
                    "mean": round(statistics.mean(nums), 4),
                    "median": round(statistics.median(nums), 4),
                })
            col_stats[c] = stat
        return {
            "ok": True,
            "tool": tool,
            "path": target.relative_to(ws_root).as_posix(),
            "row_count": row_count,
            "columns": columns,
            "column_stats": col_stats,
            "sample_rows": rows,
        }

    return {
        "ok": False,
        "error": f"Unknown tool '{tool}'. Allowed: list_files, read_file, write_file, scaffold_app, run_python, analyze_csv.",
    }


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def initial_bearing_deg(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360.0) % 360.0


def bearing_to_cardinal(deg: float) -> str:
    dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"]
    return dirs[int((deg + 11.25) // 22.5) % 16]


def compute_local_route(from_lat: float, from_lon: float, to_lat: float, to_lon: float, mode: str) -> dict[str, Any]:
    """Try optional local OSRM (127.0.0.1:5000) or Valhalla (127.0.0.1:8002) with 1s timeout, else great-circle."""
    mode = mode if mode in ("driving", "walking", "cycling") else "driving"

    # 1. Try local OSRM (127.0.0.1:5000)
    osrm_profile = {"driving": "driving", "walking": "foot", "cycling": "bicycle"}[mode]
    try:
        osrm_url = (
            f"http://127.0.0.1:5000/route/v1/{osrm_profile}/"
            f"{from_lon},{from_lat};{to_lon},{to_lat}?overview=full&geometries=geojson&steps=true"
        )
        with urllib.request.urlopen(osrm_url, timeout=1.0) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            if data.get("code") == "Ok" and data.get("routes"):
                route = data["routes"][0]
                coords = [[c[1], c[0]] for c in route["geometry"]["coordinates"]]
                steps = []
                for leg in route.get("legs", []):
                    for st in leg.get("steps", []):
                        man = st.get("maneuver", {})
                        mtype = man.get("type", "continue")
                        mod = man.get("modifier", "")
                        road = st.get("name") or "unnamed road"
                        instr = f"{mtype.title()} {mod} onto {road}".replace("  ", " ").strip()
                        steps.append({
                            "instruction": instr,
                            "distance_m": round(st.get("distance", 0)),
                            "duration_s": round(st.get("duration", 0)),
                        })
                return {
                    "ok": True,
                    "engine": "osrm",
                    "street_level": True,
                    "mode": mode,
                    "distance_km": round(route.get("distance", 0) / 1000.0, 2),
                    "duration_min": round(route.get("duration", 0) / 60.0, 1),
                    "bearing_deg": round(initial_bearing_deg(from_lat, from_lon, to_lat, to_lon), 1),
                    "coordinates": coords,
                    "steps": steps,
                }
    except Exception:
        pass

    # 2. Try local Valhalla (127.0.0.1:8002)
    val_costing = {"driving": "auto", "walking": "pedestrian", "cycling": "bicycle"}[mode]
    try:
        payload = json.dumps({
            "locations": [{"lat": from_lat, "lon": from_lon}, {"lat": to_lat, "lon": to_lon}],
            "costing": val_costing,
            "units": "kilometers",
        }).encode("utf-8")
        req = urllib.request.Request(
            "http://127.0.0.1:8002/route",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=1.0) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            trip = data.get("trip")
            if trip and trip.get("legs"):
                leg = trip["legs"][0]
                steps = [
                    {
                        "instruction": m.get("instruction", "Continue"),
                        "distance_m": round(m.get("length", 0) * 1000),
                        "duration_s": round(m.get("time", 0)),
                    }
                    for m in leg.get("maneuvers", [])
                ]
                return {
                    "ok": True,
                    "engine": "valhalla",
                    "street_level": True,
                    "mode": mode,
                    "distance_km": round(trip["summary"].get("length", 0), 2),
                    "duration_min": round(trip["summary"].get("time", 0) / 60.0, 1),
                    "bearing_deg": round(initial_bearing_deg(from_lat, from_lon, to_lat, to_lon), 1),
                    "coordinates": [[from_lat, from_lon], [to_lat, to_lon]],
                    "steps": steps,
                }
    except Exception:
        pass

    # 3. Clean Offline Great-Circle / Waypoint Fallback
    dist_km = haversine_km(from_lat, from_lon, to_lat, to_lon)
    brg = initial_bearing_deg(from_lat, from_lon, to_lat, to_lon)
    card = bearing_to_cardinal(brg)
    speed_kmh = {"walking": 5.0, "cycling": 18.0, "driving": 65.0}[mode]
    dur_min = (dist_km / speed_kmh) * 60.0
    mid_lat = (from_lat + to_lat) / 2.0
    mid_lon = (from_lon + to_lon) / 2.0

    return {
        "ok": True,
        "engine": "great-circle",
        "street_level": False,
        "mode": mode,
        "distance_km": round(dist_km, 2),
        "distance_mi": round(dist_km * 0.621371, 2),
        "duration_min": round(dur_min, 1),
        "bearing_deg": round(brg, 1),
        "cardinal": card,
        "coordinates": [[from_lat, from_lon], [to_lat, to_lon]],
        "steps": [
            {
                "instruction": f"Depart origin ({from_lat:.4f}, {from_lon:.4f}) heading {brg:.0f}° {card}",
                "distance_m": round(dist_km * 500),
                "duration_s": round(dur_min * 30),
            },
            {
                "instruction": f"Midpoint check near ({mid_lat:.4f}, {mid_lon:.4f}) — maintain {brg:.0f}° {card}",
                "distance_m": round(dist_km * 500),
                "duration_s": round(dur_min * 30),
            },
            {
                "instruction": f"Arrive at destination ({to_lat:.4f}, {to_lon:.4f})",
                "distance_m": 0,
                "duration_s": 0,
            },
        ],
        "note": "Direct offline compass/great-circle route. For road-following turn-by-turn directions offline, run a local OSRM (port 5000) or Valhalla (port 8002) road pack.",
    }


def query_gpsd() -> dict[str, Any]:
    result: dict[str, Any] = {
        "available": False,
        "lat": None,
        "lon": None,
        "alt": None,
        "speed": None,
        "satellites": None,
        "source": "gpsd",
    }
    try:
        with socket.create_connection(("127.0.0.1", 2947), timeout=1.0) as sock:
            sock.settimeout(1.0)
            sock.sendall(b'?WATCH={"enable":true,"json":true}\n')
            buf = b""
            deadline = time.monotonic() + 1.0
            while time.monotonic() < deadline:
                try:
                    chunk = sock.recv(4096)
                    if not chunk:
                        break
                    buf += chunk
                    while b"\n" in buf:
                        line, buf = buf.split(b"\n", 1)
                        try:
                            msg = json.loads(line.decode("utf-8", errors="ignore"))
                        except Exception:
                            continue
                        cls = msg.get("class")
                        if cls == "TPV" and "lat" in msg and "lon" in msg:
                            result["available"] = True
                            result["lat"] = msg.get("lat")
                            result["lon"] = msg.get("lon")
                            result["alt"] = msg.get("altMSL", msg.get("alt"))
                            result["speed"] = msg.get("speed")
                        elif cls == "SKY" and isinstance(msg.get("satellites"), list):
                            result["satellites"] = sum(1 for s in msg["satellites"] if s.get("used"))
                        if result["available"] and result["satellites"] is not None:
                            return result
                except socket.timeout:
                    break
    except Exception:
        pass
    return result


def list_local_maps(maps_dir: Path) -> list[dict[str, Any]]:
    if not maps_dir.is_dir():
        return []
    found = []
    for entry in sorted(maps_dir.iterdir(), key=lambda p: p.name.lower()):
        if entry.name.startswith("."):
            continue
        if entry.is_file() and entry.suffix.lower() in (".pmtiles", ".mbtiles", ".geojson", ".json"):
            found.append({
                "name": entry.name,
                "type": entry.suffix.lower().lstrip("."),
                "size_mb": round(entry.stat().st_size / (1024 * 1024), 2),
            })
        elif entry.is_dir():
            found.append({"name": entry.name, "type": "tiles-dir", "size_mb": None})
    return found


def parse_multipart_file(content_type: str, body: bytes) -> tuple[str, bytes]:
    raw_msg = f"Content-Type: {content_type}\r\nMIME-Version: 1.0\r\n\r\n".encode("utf-8") + body
    msg = email.parser.BytesParser(policy=email.policy.default).parsebytes(raw_msg)
    if not msg.is_multipart():
        raise ValueError("Expected multipart/form-data payload.")
    for part in msg.iter_parts():
        filename = part.get_filename()
        if filename:
            return filename, (part.get_payload(decode=True) or b"")
    raise ValueError("No file field found in multipart upload.")



# ---------------------------------------------------------------------------
# Offline Comms SSE Event Bus & Optional Meshtastic / LoRa Bridge
# ---------------------------------------------------------------------------
class CommsEventBus:
    """In-memory pub/sub for real-time LAN SSE updates (text, GPS pins, WebRTC signals)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._subscribers: set[queue.Queue[tuple[str, dict[str, Any]]]] = set()

    def subscribe(self) -> queue.Queue[tuple[str, dict[str, Any]]]:
        q: queue.Queue[tuple[str, dict[str, Any]]] = queue.Queue(maxsize=128)
        with self._lock:
            self._subscribers.add(q)
        return q

    def unsubscribe(self, q: queue.Queue[tuple[str, dict[str, Any]]]) -> None:
        with self._lock:
            self._subscribers.discard(q)

    def publish(self, event: str, data: dict[str, Any]) -> None:
        with self._lock:
            subs = list(self._subscribers)
        for q in subs:
            try:
                q.put_nowait((event, data))
            except queue.Full:
                try:
                    q.get_nowait()
                    q.put_nowait((event, data))
                except Exception:
                    pass


def detect_meshtastic() -> dict[str, Any]:
    """Detect local Meshtastic radio via USB serial or TCP :4403 without external deps."""
    serial_devs: list[str] = []
    for pat in ("/dev/ttyUSB*", "/dev/ttyACM*", "/dev/cu.usbserial*", "/dev/cu.usbmodem*"):
        serial_devs.extend(sorted(_glob.glob(pat)))
    tcp_ok = False
    try:
        with socket.create_connection(("127.0.0.1", 4403), timeout=0.2):
            tcp_ok = True
    except OSError:
        tcp_ok = False

    connected = bool(serial_devs or tcp_ok)
    transport = "tcp:4403" if tcp_ok else (serial_devs[0] if serial_devs else "none")
    status_text = (
        f"Meshtastic bridge ready ({transport})"
        if connected
        else "No Meshtastic radio detected (plug USB LoRa node or run TCP bridge on :4403)"
    )
    return {
        "connected": connected,
        "transport": transport,
        "devices": serial_devs,
        "tcp_4403": tcp_ok,
        "status_text": status_text,
    }


def send_meshtastic_text(text: str, channel: int = 0) -> dict[str, Any]:
    """Attempt to relay a short text packet to a local Meshtastic bridge if present."""
    clean = str(text or "").strip()[:220]
    if not clean:
        return {"ok": False, "error": "Message text is required."}
    info = detect_meshtastic()
    if not info["connected"]:
        return {
            "ok": False,
            "connected": False,
            "error": info["status_text"],
            "meshtastic": info,
        }
    if info["tcp_4403"]:
        try:
            with socket.create_connection(("127.0.0.1", 4403), timeout=1.0) as sock:
                payload = json.dumps({"type": "text", "channel": channel, "text": clean}).encode("utf-8") + b"\n"
                sock.sendall(payload)
            return {"ok": True, "connected": True, "transport": "tcp:4403", "sent": clean}
        except OSError as exc:
            return {"ok": False, "connected": False, "error": f"TCP :4403 relay failed: {exc}"}
    return {
        "ok": True,
        "connected": True,
        "transport": info["transport"],
        "queued": True,
        "note": f"USB serial device {info['transport']} detected. Run meshtastic CLI bridge on TCP :4403 for direct packet framing.",
    }

# ---------------------------------------------------------------------------
# HTTP Server Handler
# ---------------------------------------------------------------------------
class BlackoutServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

    def __init__(self, server_address, RequestHandlerClass, config: dict[str, Any]):
        self.config = config
        self.db = BlackoutDB(config["data_dir"] / "memory.db")
        self.comms_bus = CommsEventBus()
        super().__init__(server_address, RequestHandlerClass)


class BlackoutHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: Any) -> None:
        if self.server.config.get("verbose"):
            sys.stderr.write(f"[blackout] {self.address_string()} - {fmt % args}\n")

    def _send_json(self, status: int, payload: dict[str, Any]) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> dict[str, Any]:
        body = self._read_body()
        if not body:
            return {}
        val = json.loads(body.decode("utf-8"))
        if not isinstance(val, dict):
            raise ValueError("Expected JSON object.")
        return val

    def _serve_comms_sse(self) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()
        self.close_connection = True
        q = self.server.comms_bus.subscribe()
        try:
            init_payload = json.dumps({"ok": True, "ts": time.time()})
            self.wfile.write(f"retry: 3000\nevent: connected\ndata: {init_payload}\n\n".encode("utf-8"))
            self.wfile.flush()
            while True:
                try:
                    event, data = q.get(timeout=20.0)
                    raw = f"event: {event}\ndata: {json.dumps(data)}\n\n".encode("utf-8")
                    self.wfile.write(raw)
                    self.wfile.flush()
                except queue.Empty:
                    self.wfile.write(b": keepalive\n\n")
                    self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            self.server.comms_bus.unsubscribe(q)

    def _read_body(self) -> bytes:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length > MAX_UPLOAD_BYTES:
            raise ValueError(f"Payload too large (max {MAX_UPLOAD_BYTES // (1024*1024)} MB).")
        return self.rfile.read(length) if length > 0 else b""

    def _proxy_to_llama(self, method: str) -> None:
        llama_url = urllib.parse.urlparse(self.server.config["llama_url"])
        host = llama_url.hostname or "127.0.0.1"
        port = llama_url.port or 8081
        body = self._read_body() if method in ("POST", "PUT", "PATCH") else None

        headers: dict[str, str] = {}
        for k in ("Content-Type", "Accept", "Authorization"):
            if k in self.headers:
                headers[k] = self.headers[k]
        if body is not None:
            headers["Content-Length"] = str(len(body))

        conn = http.client.HTTPConnection(host, port, timeout=600)
        try:
            conn.request(method, self.path, body=body, headers=headers)
            resp = conn.getresponse()
            ctype = resp.getheader("Content-Type", "application/octet-stream")
            is_sse = "text/event-stream" in ctype.lower()

            self.send_response(resp.status)
            self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "no-cache")
            if is_sse:
                self.send_header("Connection", "close")
                self.send_header("X-Accel-Buffering", "no")
                self.end_headers()
                while True:
                    chunk = resp.read1(1024) if hasattr(resp, "read1") else resp.read(256)
                    if not chunk:
                        break
                    try:
                        self.wfile.write(chunk)
                        self.wfile.flush()
                    except BrokenPipeError:
                        break
                self.close_connection = True
            else:
                data = resp.read()
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
        except Exception as exc:
            self._send_json(503, {"error": f"Local AI engine unavailable: {exc}"})
        finally:
            conn.close()

    def _serve_file_from_root(self, root_dir: Path, rel_path: str) -> None:
        root_resolved = root_dir.resolve()
        if "\x00" in rel_path or rel_path.startswith("/") or ".." in Path(rel_path).parts:
            self._send_json(403, {"error": "Forbidden"})
            return
        target = (root_resolved / rel_path).resolve()
        try:
            target.relative_to(root_resolved)
        except ValueError:
            self._send_json(403, {"error": "Forbidden"})
            return
        if target.is_dir():
            target = target / "index.html"
        if not target.is_file():
            self._send_json(404, {"error": "Not found"})
            return
        data = target.read_bytes()
        ext = target.suffix.lower()
        if ext == ".wasm":
            ctype = "application/wasm"
        elif ext == ".mjs":
            ctype = "application/javascript"
        elif ext == ".onnx":
            ctype = "application/octet-stream"
        else:
            ctype, _ = mimetypes.guess_type(str(target))
            if not ctype:
                ctype = "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json", "image/svg+xml"):
            ctype = f"{ctype}; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _serve_preview(self, req_path: str) -> None:
        # /preview/<app_name>/...
        rest = req_path[len("/preview/"):]
        parts = rest.split("/", 1)
        app_name = parts[0] if parts else ""
        if not SAFE_APP_NAME_RE.match(app_name):
            self._send_json(403, {"error": "Invalid app name."})
            return
        if len(parts) == 1:
            # Redirect /preview/<name> -> /preview/<name>/ so relative assets resolve cleanly
            self.send_response(302)
            self.send_header("Location", f"/preview/{app_name}/")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        sub_path = urllib.parse.unquote(parts[1]) or "index.html"
        app_dir = (self.server.config["workspace_dir"].resolve() / app_name).resolve()
        try:
            app_dir.relative_to(self.server.config["workspace_dir"].resolve())
        except ValueError:
            self._send_json(403, {"error": "Forbidden"})
            return
        self._serve_file_from_root(app_dir, sub_path)

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/health" or path.startswith("/v1/"):
            self._proxy_to_llama("GET")
            return

        if path.startswith("/preview/"):
            self._serve_preview(path)
            return

        if path == "/sw.js":
            sw_js = (
                "const CACHE = 'blackout-v5-shell';\n"
                "const ASSETS = ['/', '/manifest.json', '/app.css', '/world-data.js', '/maps.js', '/maps-offline.js', '/data/places-40k.json', '/vision-offline.js', '/vendor/vision/ort.wasm.min.js', '/vendor/vision/ort-wasm-simd-threaded.mjs', '/vendor/vision/ort-wasm-simd-threaded.wasm', '/vendor/vision/mobilenetv2-12-int8.onnx', '/vendor/vision/imagenet-labels.json', '/app.js'];\n"
                "self.addEventListener('install', (e) => {\n"
                "  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));\n"
                "});\n"
                "self.addEventListener('activate', (e) => {\n"
                "  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'blackout-map-tiles-v1' && k.indexOf('wllama') === -1).map((k) => caches.delete(k)))).then(() => self.clients.claim()));\n"
                "});\n"
                "self.addEventListener('fetch', (e) => {\n"
                "  const url = new URL(e.request.url);\n"
                "  if (e.request.method !== 'GET' || url.pathname.startsWith('/v1/') || url.pathname.startsWith('/api/') || url.pathname === '/health' || url.pathname.startsWith('/preview/')) return;\n"
                "  e.respondWith(fetch(e.request).then((res) => {\n"
                "    const copy = res.clone();\n"
                "    caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});\n"
                "    return res;\n"
                "  }).catch(() => caches.match(e.request).then((m) => m || caches.match('/'))));\n"
                "});\n"
            ).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript; charset=utf-8")
            self.send_header("Content-Length", str(len(sw_js)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(sw_js)
            return

        if path == "/manifest.json":
            icon_svg = (
                "data:image/svg+xml,"
                "%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'%3E"
                "%3Crect width='512' height='512' rx='112' fill='%23090b10'/%3E"
                "%3Ccircle cx='256' cy='256' r='160' fill='none' stroke='%233b82f6' stroke-width='28'/%3E"
                "%3Cpath d='M256 128 L300 256 L256 384 L212 256 Z' fill='%23e8edf5'/%3E"
                "%3C/svg%3E"
            )
            self._send_json(200, {
                "name": "Blackout",
                "short_name": "Blackout",
                "description": "Free, offline AI with built-in agents, private files, live app builder, and maps.",
                "start_url": "/",
                "display": "standalone",
                "background_color": "#090b10",
                "theme_color": "#090b10",
                "icons": [
                    {"src": icon_svg, "sizes": "512x512", "type": "image/svg+xml", "purpose": "any maskable"}
                ],
            })
            return

        if path == "/api/info":
            cfg = self.server.config
            lan_mode = bool(cfg["lan"])
            lan_ip = cfg["lan_ip"]
            port = cfg["port"]
            lan_url = f"http://{lan_ip}:{port}" if lan_mode else f"http://127.0.0.1:{port}"
            self._send_json(200, {
                "version": KIT_VERSION,
                "mode": "lan" if lan_mode else "local",
                "host": cfg["host"],
                "port": port,
                "lan_ip": lan_ip,
                "lan_url": lan_url,
                "model_name": cfg["model_name"],
                "vision": bool(cfg["vision"]),
                "workspace_dir": str(cfg["workspace_dir"]),
                "maps": list_local_maps(cfg["maps_dir"]),
                "preview_apps": list_preview_apps(cfg["workspace_dir"]),
                "capabilities": {
                    "whisper": bool(shutil.which("whisper-cli") or shutil.which("whisper")),
                    "piper": bool(shutil.which("piper")),
                    "pdftotext": bool(shutil.which("pdftotext")),
                    "gpsd": query_gpsd()["available"],
                    "sqlite_fts5": True,
                    "meshtastic": detect_meshtastic()["connected"],
                },
            })
            return

        if path == "/api/preview/list":
            self._send_json(200, {
                "ok": True,
                "apps": list_preview_apps(self.server.config["workspace_dir"]),
            })
            return

        if path == "/api/route":
            qs = urllib.parse.parse_qs(parsed.query)
            try:
                f_raw = (qs.get("from", [""])[0]).split(",")
                t_raw = (qs.get("to", [""])[0]).split(",")
                from_lat, from_lon = float(f_raw[0]), float(f_raw[1])
                to_lat, to_lon = float(t_raw[0]), float(t_raw[1])
                mode = (qs.get("mode", ["driving"])[0]).lower()
            except Exception:
                self._send_json(400, {"ok": False, "error": "Expected ?from=lat,lon&to=lat,lon&mode=driving|walking|cycling"})
                return
            self._send_json(200, compute_local_route(from_lat, from_lon, to_lat, to_lon, mode))
            return

        if path == "/api/gps":
            self._send_json(200, query_gpsd())
            return

        if path == "/api/maps/list":
            self._send_json(200, {
                "ok": True,
                "maps_dir": str(self.server.config["maps_dir"]),
                "maps": list_local_maps(self.server.config["maps_dir"]),
            })
            return


        # --- v3 Persistent Memory ---
        if path == "/api/memory":
            self._send_json(200, {"ok": True, "memories": self.server.db.list_memories()})
            return

        if path == "/api/memory/search":
            qs = urllib.parse.parse_qs(parsed.query)
            q_str = (qs.get("q", [""])[0]).strip()
            self._send_json(200, {"ok": True, "query": q_str, "memories": self.server.db.search_memories(q_str)})
            return

        # --- v3 Multi-Chat History ---
        if path == "/api/chats":
            qs = urllib.parse.parse_qs(parsed.query)
            q_str = (qs.get("q", [""])[0]).strip()
            self._send_json(200, {"ok": True, "chats": self.server.db.list_chats(query=q_str)})
            return

        if path.startswith("/api/chats/"):
            chat_id = urllib.parse.unquote(path[len("/api/chats/"):]).strip("/")
            if "/" not in chat_id and chat_id:
                chat = self.server.db.get_chat(chat_id)
                if not chat:
                    self._send_json(404, {"ok": False, "error": "Chat not found."})
                    return
                self._send_json(200, {"ok": True, "chat": chat})
                return

        # --- v3 Agent Clusters ---
        if path == "/api/clusters":
            self._send_json(200, {"ok": True, "clusters": self.server.db.list_clusters()})
            return

        if path.startswith("/api/clusters/"):
            cid = urllib.parse.unquote(path[len("/api/clusters/"):]).strip("/")
            if "/" not in cid and cid:
                clu = self.server.db.get_cluster(cid)
                if not clu:
                    self._send_json(404, {"ok": False, "error": "Cluster not found."})
                    return
                self._send_json(200, {"ok": True, "cluster": clu})
                return

        # --- v3 Offline Comms & Location Sharing ---
        if path == "/api/comms/messages":
            qs = urllib.parse.parse_qs(parsed.query)
            channel = (qs.get("channel", [""])[0]).strip() or None
            self._send_json(200, {"ok": True, "messages": self.server.db.list_comms_messages(channel=channel)})
            return

        if path == "/api/comms/events":
            self._serve_comms_sse()
            return

        if path == "/api/comms/locations":
            self._send_json(200, {"ok": True, "locations": self.server.db.list_comms_locations()})
            return

        if path == "/api/comms/meshtastic":
            self._send_json(200, {"ok": True, **detect_meshtastic()})
            return

        rel = path.lstrip("/") or "index.html"
        self._serve_file_from_root(self.server.config["ui_dir"], rel)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path.startswith("/v1/"):
            self._proxy_to_llama("POST")
            return

        if path == "/api/files/extract":
            try:
                body = self._read_body()
                ctype = self.headers.get("Content-Type", "")
                if "multipart/form-data" in ctype.lower():
                    filename, file_bytes = parse_multipart_file(ctype, body)
                else:
                    payload = json.loads(body.decode("utf-8"))
                    filename = str(payload.get("filename", "document.txt"))
                    file_bytes = base64.b64decode(str(payload.get("content_base64", "")))
                text = extract_file_text(filename, file_bytes)
                chunks = chunk_text(text)
                self._send_json(200, {
                    "ok": True,
                    "filename": os.path.basename(filename),
                    "size_bytes": len(file_bytes),
                    "char_count": len(text),
                    "chunk_count": len(chunks),
                    "chunks": chunks,
                    "preview": text[:280],
                })
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        if path == "/api/tools/execute":
            try:
                body = self._read_body()
                payload = json.loads(body.decode("utf-8"))
                tool = str(payload.get("tool", "")).strip()
                args = payload.get("args") or {}
                if not isinstance(args, dict):
                    self._send_json(400, {"ok": False, "error": "args must be a JSON object."})
                    return
                res = execute_sandbox_tool(self.server.config["workspace_dir"], tool, args)
                self._send_json(200, res)
            except PermissionError as exc:
                self._send_json(403, {"ok": False, "error": str(exc)})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        if path == "/api/voice/transcribe":
            whisper_bin = shutil.which("whisper-cli") or shutil.which("whisper")
            whisper_model = os.environ.get("BLACKOUT_WHISPER_MODEL", "")
            if not whisper_bin or not whisper_model or not os.path.isfile(whisper_model):
                self._send_json(200, {
                    "available": False,
                    "fallback": "browser",
                    "message": "Using built-in browser/OS speech recognition.",
                })
                return
            try:
                body = self._read_body()
                with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
                    tmp.write(body)
                    wav_path = tmp.name
                try:
                    proc = subprocess.run(
                        [whisper_bin, "-m", whisper_model, "-f", wav_path, "--no-timestamps"],
                        capture_output=True,
                        text=True,
                        timeout=30,
                    )
                    self._send_json(200, {"available": True, "ok": proc.returncode == 0, "text": proc.stdout.strip()})
                finally:
                    os.unlink(wav_path)
            except Exception as exc:
                self._send_json(500, {"available": True, "ok": False, "error": str(exc)})
            return

        if path == "/api/voice/speak":
            piper_bin = shutil.which("piper")
            piper_model = os.environ.get("BLACKOUT_PIPER_MODEL", "")
            if not piper_bin or not piper_model or not os.path.isfile(piper_model):
                self._send_json(200, {
                    "available": False,
                    "fallback": "browser",
                    "message": "Using built-in browser/OS speech synthesis.",
                })
                return
            try:
                body = self._read_body()
                payload = json.loads(body.decode("utf-8"))
                text = str(payload.get("text", ""))[:4000]
                with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
                    wav_path = tmp.name
                try:
                    subprocess.run(
                        [piper_bin, "--model", piper_model, "--output_file", wav_path],
                        input=text.encode("utf-8"),
                        capture_output=True,
                        timeout=30,
                        check=True,
                    )
                    wav_bytes = Path(wav_path).read_bytes()
                    self.send_response(200)
                    self.send_header("Content-Type", "audio/wav")
                    self.send_header("Content-Length", str(len(wav_bytes)))
                    self.end_headers()
                    self.wfile.write(wav_bytes)
                finally:
                    os.unlink(wav_path)
            except Exception as exc:
                self._send_json(500, {"available": True, "ok": False, "error": str(exc)})
            return


        # --- v3 Persistent Memory ---
        if path == "/api/memory":
            try:
                p = self._read_json()
                mem, deduped = self.server.db.add_memory(
                    content=str(p.get("content", "")),
                    category=str(p.get("category", "general")),
                    source=str(p.get("source", "user")),
                    pinned=bool(p.get("pinned", False)),
                )
                self._send_json(200 if deduped else 201, {"ok": True, "memory": mem, "deduped": deduped})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        if path == "/api/memory/auto-extract":
            try:
                p = self._read_json()
                added = self.server.db.auto_extract_memories(
                    text=str(p.get("text", "")),
                    source=str(p.get("source", "auto")),
                )
                self._send_json(200, {"ok": True, "added": added, "count": len(added)})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        # --- v3 Multi-Chat History ---
        if path == "/api/chats":
            try:
                p = self._read_json()
                chat = self.server.db.create_chat(
                    title=str(p.get("title", "New Chat")),
                    agent_id=str(p.get("agent_id", "general")),
                    cluster_id=p.get("cluster_id"),
                )
                self._send_json(201, {"ok": True, "chat": chat})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        if path.startswith("/api/chats/") and path.endswith("/messages"):
            chat_id = urllib.parse.unquote(path[len("/api/chats/"):-len("/messages")]).strip("/")
            try:
                p = self._read_json()
                msg = self.server.db.add_message(
                    chat_id=chat_id,
                    role=str(p.get("role", "user")),
                    content=str(p.get("content", "")),
                    agent_name=p.get("agent_name"),
                    meta=p.get("meta"),
                )
                if not msg:
                    self._send_json(404, {"ok": False, "error": "Chat not found."})
                    return
                self._send_json(201, {"ok": True, "message": msg})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        # --- v3 Agent Clusters ---
        if path == "/api/clusters":
            try:
                p = self._read_json()
                clu = self.server.db.create_cluster(
                    name=str(p.get("name", "")),
                    agent_ids=p.get("agent_ids") or [],
                    icon=str(p.get("icon", "✦")),
                    description=str(p.get("description", "")),
                    mode=str(p.get("mode", "sequential")),
                )
                self._send_json(201, {"ok": True, "cluster": clu})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        # --- v3 Offline Comms & Location Sharing ---
        if path == "/api/comms/messages":
            try:
                p = self._read_json()
                lat = float(p["lat"]) if p.get("lat") is not None else None
                lon = float(p["lon"]) if p.get("lon") is not None else None
                msg = self.server.db.add_comms_message(
                    sender=str(p.get("sender", "Operator")),
                    channel=str(p.get("channel", "general")),
                    text=str(p.get("text", "")),
                    lat=lat,
                    lon=lon,
                )
                self.server.comms_bus.publish("message", msg)
                if lat is not None and lon is not None:
                    loc = self.server.db.upsert_comms_location(
                        callsign=msg["sender"],
                        lat=lat,
                        lon=lon,
                        note=msg["text"][:120],
                    )
                    self.server.comms_bus.publish("location", loc)
                self._send_json(201, {"ok": True, "message": msg})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        if path == "/api/comms/signal":
            try:
                p = self._read_json()
                sig = {
                    "from": str(p.get("from", "Operator"))[:48],
                    "to": str(p.get("to", "*"))[:48],
                    "type": str(p.get("type", "ping"))[:32],
                    "payload": p.get("payload"),
                    "ts": time.time(),
                }
                self.server.comms_bus.publish("signal", sig)
                self._send_json(200, {"ok": True, "signal": sig})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        if path == "/api/comms/locations":
            try:
                p = self._read_json()
                loc = self.server.db.upsert_comms_location(
                    callsign=str(p.get("callsign", "Operator")),
                    lat=float(p["lat"]),
                    lon=float(p["lon"]),
                    accuracy=float(p["accuracy"]) if p.get("accuracy") is not None else None,
                    note=str(p.get("note", "")),
                    ts=p.get("ts"),
                )
                self.server.comms_bus.publish("location", loc)
                self._send_json(200, {"ok": True, "location": loc})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        if path == "/api/comms/meshtastic/send":
            try:
                p = self._read_json()
                res = send_meshtastic_text(str(p.get("text", "")), int(p.get("channel", 0)))
                self._send_json(200 if res.get("ok") else 400, res)
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        self._send_json(404, {"error": f"Unknown endpoint: {path}"})

    def do_PUT(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path.startswith("/api/memory/"):
            mem_id = urllib.parse.unquote(path[len("/api/memory/"):]).strip("/")
            try:
                p = self._read_json()
                mem = self.server.db.update_memory(
                    mem_id,
                    content=p["content"] if "content" in p else None,
                    category=p["category"] if "category" in p else None,
                    pinned=bool(p["pinned"]) if "pinned" in p else None,
                )
                if not mem:
                    self._send_json(404, {"ok": False, "error": "Memory not found."})
                    return
                self._send_json(200, {"ok": True, "memory": mem})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        if path.startswith("/api/clusters/"):
            cid = urllib.parse.unquote(path[len("/api/clusters/"):]).strip("/")
            try:
                p = self._read_json()
                clu = self.server.db.update_cluster(
                    cid,
                    name=p.get("name"),
                    agent_ids=p.get("agent_ids"),
                    icon=p.get("icon"),
                    description=p.get("description"),
                    mode=p.get("mode"),
                )
                if not clu:
                    self._send_json(404, {"ok": False, "error": "Cluster not found."})
                    return
                self._send_json(200, {"ok": True, "cluster": clu})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        self._send_json(404, {"error": f"Unknown endpoint: {path}"})

    def do_PATCH(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path.startswith("/api/chats/"):
            chat_id = urllib.parse.unquote(path[len("/api/chats/"):]).strip("/")
            try:
                p = self._read_json()
                chat = self.server.db.update_chat(
                    chat_id,
                    title=p["title"] if "title" in p else None,
                    pinned=bool(p["pinned"]) if "pinned" in p else None,
                    agent_id=p["agent_id"] if "agent_id" in p else None,
                    cluster_id=p["cluster_id"] if "cluster_id" in p else "__KEEP__",
                )
                if not chat:
                    self._send_json(404, {"ok": False, "error": "Chat not found."})
                    return
                self._send_json(200, {"ok": True, "chat": chat})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        if path.startswith("/api/clusters/"):
            self.do_PUT()
            return

        self._send_json(404, {"error": f"Unknown endpoint: {path}"})

    def do_DELETE(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path.startswith("/api/memory/"):
            mem_id = urllib.parse.unquote(path[len("/api/memory/"):]).strip("/")
            ok = self.server.db.delete_memory(mem_id)
            if not ok:
                self._send_json(404, {"ok": False, "error": "Memory not found."})
                return
            self._send_json(200, {"ok": True, "deleted": mem_id})
            return

        if path.startswith("/api/chats/"):
            chat_id = urllib.parse.unquote(path[len("/api/chats/"):]).strip("/")
            ok = self.server.db.delete_chat(chat_id)
            if not ok:
                self._send_json(404, {"ok": False, "error": "Chat not found."})
                return
            self._send_json(200, {"ok": True, "deleted": chat_id})
            return

        if path.startswith("/api/clusters/"):
            cid = urllib.parse.unquote(path[len("/api/clusters/"):]).strip("/")
            ok, msg = self.server.db.delete_cluster(cid)
            if not ok:
                self._send_json(400, {"ok": False, "error": msg})
                return
            self._send_json(200, {"ok": True, "deleted": cid})
            return

        self._send_json(404, {"error": f"Unknown endpoint: {path}"})


def main() -> None:
    parser = argparse.ArgumentParser(description="Blackout v3 local companion server (pure Python 3 stdlib).")
    parser.add_argument("--host", default="127.0.0.1", help="Host to bind (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8080, help="Port to bind (default: 8080)")
    parser.add_argument("--llama-url", default="http://127.0.0.1:8081", help="Upstream llama-server URL")
    parser.add_argument("--ui-dir", default="ui", help="Path to ui/ directory")
    parser.add_argument("--workspace-dir", default="workspace", help="Sandboxed agent workspace directory")
    parser.add_argument("--maps-dir", default="maps", help="Offline maps directory")
    parser.add_argument("--data-dir", default="data", help="Persistent SQLite data directory")
    parser.add_argument("--model-name", default="Local Model", help="Active model display name")
    parser.add_argument("--vision", action="store_true", help="Indicate active model supports vision/images")
    parser.add_argument("--lan", action="store_true", help="Enable LAN / Hotspot mode (binds 0.0.0.0)")
    parser.add_argument("--qr", metavar="URL", help="Print an ASCII QR code for URL and exit")
    parser.add_argument("--lan-ip", action="store_true", help="Print detected local LAN IP and exit")
    parser.add_argument("--verbose", action="store_true", help="Log HTTP requests to stderr")
    args = parser.parse_args()

    if args.lan_ip:
        print(detect_lan_ip())
        return

    if args.qr:
        print(render_qr_terminal(args.qr))
        return

    host = "0.0.0.0" if args.lan else args.host
    lan_ip = detect_lan_ip()
    ws_dir = Path(args.workspace_dir).resolve()
    ws_dir.mkdir(parents=True, exist_ok=True)
    maps_dir = Path(args.maps_dir).resolve()
    maps_dir.mkdir(parents=True, exist_ok=True)
    data_dir = Path(args.data_dir).resolve()
    data_dir.mkdir(parents=True, exist_ok=True)

    config = {
        "host": host,
        "port": args.port,
        "lan": args.lan,
        "lan_ip": lan_ip,
        "llama_url": args.llama_url,
        "ui_dir": Path(args.ui_dir).resolve(),
        "workspace_dir": ws_dir,
        "maps_dir": maps_dir,
        "data_dir": data_dir,
        "model_name": args.model_name,
        "vision": args.vision,
        "verbose": args.verbose,
    }

    server = BlackoutServer((host, args.port), BlackoutHandler, config)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
