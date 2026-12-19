#!/usr/bin/env python3
"""
Blackout (blackout-ai) — Pure-Python BitTorrent v1 (.torrent) & Magnet URI Packager.
Zero external dependencies. Supports single files and directory trees.
"""

import argparse
import hashlib
import os
import sys
import time
import urllib.parse
from pathlib import Path
from typing import Any

DEFAULT_TRACKERS = [
    "udp://tracker.opentrackr.org:1337/announce",
    "udp://open.stealth.si:80/announce",
    "udp://tracker.torrent.eu.org:451/announce",
    "udp://exodus.desync.com:6969/announce",
    "udp://tracker.tiny-vps.com:6969/announce",
    "https://tracker.tamersunion.org:443/announce",
]


def bencode(obj: Any) -> bytes:
    if isinstance(obj, bool):
        raise TypeError("Booleans are not valid bencode types")
    if isinstance(obj, int):
        return f"i{obj}e".encode("ascii")
    if isinstance(obj, bytes):
        return f"{len(obj)}:".encode("ascii") + obj
    if isinstance(obj, str):
        raw = obj.encode("utf-8")
        return f"{len(raw)}:".encode("ascii") + raw
    if isinstance(obj, list):
        return b"l" + b"".join(bencode(x) for x in obj) + b"e"
    if isinstance(obj, dict):
        items = []
        for k, v in obj.items():
            kb = k.encode("utf-8") if isinstance(k, str) else k
            if not isinstance(kb, bytes):
                raise TypeError("Dict keys must be str or bytes")
            items.append((kb, v))
        items.sort(key=lambda kv: kv[0])
        return b"d" + b"".join(bencode(kb) + bencode(v) for kb, v in items) + b"e"
    raise TypeError(f"Unsupported bencode type: {type(obj)}")


def bdecode(data: bytes) -> Any:
    def _parse(idx: int) -> tuple[Any, int]:
        ch = data[idx : idx + 1]
        if ch == b"i":
            end = data.index(b"e", idx + 1)
            return int(data[idx + 1 : end]), end + 1
        if ch == b"l":
            idx += 1
            out = []
            while data[idx : idx + 1] != b"e":
                val, idx = _parse(idx)
                out.append(val)
            return out, idx + 1
        if ch == b"d":
            idx += 1
            out = {}
            while data[idx : idx + 1] != b"e":
                key, idx = _parse(idx)
                val, idx = _parse(idx)
                out[key] = val
            return out, idx + 1
        colon = data.index(b":", idx)
        length = int(data[idx:colon])
        start = colon + 1
        end = start + length
        return data[start:end], end

    val, end = _parse(0)
    if end != len(data):
        raise ValueError(f"Trailing bytes after bencoded object ({len(data) - end} bytes)")
    return val


def choose_piece_length(total_bytes: int) -> int:
    if total_bytes < 16 * 1024 * 1024:
        return 256 * 1024  # 256 KiB
    if total_bytes < 512 * 1024 * 1024:
        return 1024 * 1024  # 1 MiB
    if total_bytes < 4 * 1024 * 1024 * 1024:
        return 2 * 1024 * 1024  # 2 MiB
    return 4 * 1024 * 1024  # 4 MiB


def hash_pieces(file_paths: list[Path], piece_length: int) -> bytes:
    pieces = bytearray()
    buf = bytearray()
    for p in file_paths:
        with p.open("rb") as f:
            while True:
                need = piece_length - len(buf)
                chunk = f.read(need)
                if not chunk:
                    break
                buf.extend(chunk)
                if len(buf) == piece_length:
                    pieces.extend(hashlib.sha1(buf).digest())
                    buf.clear()
    if buf:
        pieces.extend(hashlib.sha1(buf).digest())
    return bytes(pieces)


def build_torrent(
    source: Path,
    output: Path,
    name: str | None = None,
    piece_length: int | None = None,
    trackers: list[str] | None = None,
    comment: str = "Blackout — Free, unrestricted AI that runs with your Wi-Fi off.",
) -> tuple[str, str]:
    source = source.resolve()
    if not source.exists():
        raise FileNotFoundError(f"Source does not exist: {source}")

    trackers = trackers or DEFAULT_TRACKERS
    torrent_name = name or source.name

    if source.is_file():
        total_size = source.stat().st_size
        plen = piece_length or choose_piece_length(total_size)
        pieces = hash_pieces([source], plen)
        info: dict[bytes, Any] = {
            b"length": total_size,
            b"name": torrent_name.encode("utf-8"),
            b"piece length": plen,
            b"pieces": pieces,
        }
    else:
        file_list: list[Path] = []
        for root, dirs, filenames in os.walk(source):
            dirs[:] = sorted(d for d in dirs if d not in {".git", "__pycache__"})
            for fn in sorted(filenames):
                if fn == ".DS_Store":
                    continue
                file_list.append(Path(root) / fn)
        if not file_list:
            raise ValueError(f"Directory is empty: {source}")
        file_list.sort(key=lambda p: p.relative_to(source).as_posix())
        total_size = sum(p.stat().st_size for p in file_list)
        plen = piece_length or choose_piece_length(total_size)
        pieces = hash_pieces(file_list, plen)
        files_meta = [
            {
                b"length": p.stat().st_size,
                b"path": [part.encode("utf-8") for part in p.relative_to(source).parts],
            }
            for p in file_list
        ]
        info = {
            b"files": files_meta,
            b"name": torrent_name.encode("utf-8"),
            b"piece length": plen,
            b"pieces": pieces,
        }

    meta: dict[bytes, Any] = {
        b"announce": trackers[0].encode("utf-8"),
        b"announce-list": [[t.encode("utf-8")] for t in trackers],
        b"comment": comment.encode("utf-8"),
        b"created by": b"blackout-ai/package_p2p.py",
        b"creation date": int(time.time()),
        b"info": info,
    }

    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(bencode(meta))

    info_hash = hashlib.sha1(bencode(info)).hexdigest()
    params = [("xt", f"urn:btih:{info_hash}"), ("dn", torrent_name)]
    for tr in trackers:
        params.append(("tr", tr))
    magnet = "magnet:?" + "&".join(f"{k}={urllib.parse.quote(v, safe=':')}" for k, v in params)
    return info_hash, magnet


def verify_torrent(torrent_path: Path) -> None:
    raw = torrent_path.read_bytes()
    decoded = bdecode(raw)
    if not isinstance(decoded, dict) or b"info" not in decoded:
        raise ValueError("Invalid torrent: missing top-level 'info' dictionary")
    info = decoded[b"info"]
    pieces = info[b"pieces"]
    if len(pieces) % 20 != 0:
        raise ValueError("Invalid torrent: 'pieces' length is not a multiple of 20")
    info_hash = hashlib.sha1(bencode(info)).hexdigest()
    name = info[b"name"].decode("utf-8", errors="replace")
    num_pieces = len(pieces) // 20
    if b"files" in info:
        total_size = sum(f[b"length"] for f in info[b"files"])
        mode = f"multi-file ({len(info[b'files'])} files)"
    else:
        total_size = info[b"length"]
        mode = "single-file"
    print(f"VALID TORRENT: {torrent_path}")
    print(f"  Name:         {name}")
    print(f"  Mode:         {mode}")
    print(f"  Total size:   {total_size} bytes")
    print(f"  Piece length: {info[b'piece length']} bytes ({num_pieces} pieces)")
    print(f"  Info-hash:    {info_hash}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Create or verify a BitTorrent v1 .torrent file and magnet URI.")
    parser.add_argument("source", nargs="?", help="File or directory to package")
    parser.add_argument("-o", "--output", help="Output .torrent path (default: <source>.torrent)")
    parser.add_argument("--name", help="Override torrent display name")
    parser.add_argument("--piece-length", type=int, help="Piece length in bytes (power of 2)")
    parser.add_argument("--verify", help="Verify an existing .torrent file instead of creating one")
    args = parser.parse_args()

    if args.verify:
        verify_torrent(Path(args.verify))
        return

    if not args.source:
        parser.error("Provide a source file/directory, or --verify <file.torrent>")

    src = Path(args.source)
    out = Path(args.output) if args.output else src.with_suffix(src.suffix + ".torrent")
    info_hash, magnet = build_torrent(src, out, name=args.name, piece_length=args.piece_length)
    print(f"Created:   {out}")
    print(f"Info-hash: {info_hash}")
    print(f"Magnet:    {magnet}")


if __name__ == "__main__":
    main()
