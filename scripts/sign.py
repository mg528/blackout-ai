#!/usr/bin/env python3
"""
Blackout (blackout-ai) — Cryptographic Manifest & Ed25519 Signing Tool.
Uses only Python 3 standard library + OpenSSL (Ed25519). Zero third-party deps.
"""

import argparse
import base64
import hashlib
import os
import subprocess
import sys
import tempfile
from pathlib import Path

EXCLUDE_FILES = {"MANIFEST.sha256", "MANIFEST.sha256.sig", ".DS_Store"}
EXCLUDE_DIRS = {".git", "__pycache__", "bin", "workspace", "maps"}
# Runtime SQLite/memory dir at kit root only; ui/data and docs/data hold shipped offline map data.
EXCLUDE_ROOT_DIRS = {"data"}
EXCLUDE_EXTS = {".gguf", ".part", ".key", ".pem", ".pmtiles", ".mbtiles"}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(1 << 20)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def collect_kit_files(kit_dir: Path) -> list[Path]:
    files: list[Path] = []
    for root, dirs, filenames in os.walk(kit_dir):
        at_root = Path(root).resolve() == kit_dir.resolve()
        dirs[:] = sorted(d for d in dirs if d not in EXCLUDE_DIRS and not (at_root and d in EXCLUDE_ROOT_DIRS))
        for name in sorted(filenames):
            if name in EXCLUDE_FILES:
                continue
            p = Path(root) / name
            if p.suffix.lower() in EXCLUDE_EXTS:
                continue
            files.append(p)
    files.sort(key=lambda p: p.relative_to(kit_dir).as_posix())
    return files


def generate_keypair(priv_path: Path, pub_path: Path) -> None:
    priv_path.parent.mkdir(parents=True, exist_ok=True)
    pub_path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["openssl", "genpkey", "-algorithm", "ED25519", "-out", str(priv_path)],
        check=True,
    )
    os.chmod(priv_path, 0o600)
    subprocess.run(
        ["openssl", "pkey", "-in", str(priv_path), "-pubout", "-out", str(pub_path)],
        check=True,
    )
    print(f"Generated Ed25519 keypair:\n  Private (KEEP SECRET): {priv_path}\n  Public  (DISTRIBUTE):  {pub_path}")


def sign_manifest(kit_dir: Path, priv_key: Path, allow_key_in_kit: bool = False) -> None:
    kit_resolved = kit_dir.resolve()
    key_resolved = priv_key.resolve()
    if not allow_key_in_kit:
        try:
            key_resolved.relative_to(kit_resolved)
            print(
                f"ERROR: Private key {key_resolved} is inside kit directory {kit_resolved}!\n"
                "Move your private key outside the kit before signing so it is never packaged publicly.",
                file=sys.stderr,
            )
            sys.exit(2)
        except ValueError:
            pass

    files = collect_kit_files(kit_resolved)
    manifest_lines = []
    for f in files:
        rel = f.relative_to(kit_resolved).as_posix()
        digest = sha256_file(f)
        manifest_lines.append(f"{digest}  {rel}")

    manifest_path = kit_resolved / "MANIFEST.sha256"
    manifest_path.write_text("\n".join(manifest_lines) + "\n", encoding="utf-8")

    with tempfile.NamedTemporaryFile(delete=False) as tmp:
        raw_sig_path = Path(tmp.name)

    try:
        subprocess.run(
            [
                "openssl",
                "pkeyutl",
                "-sign",
                "-inkey",
                str(key_resolved),
                "-rawin",
                "-in",
                str(manifest_path),
                "-out",
                str(raw_sig_path),
            ],
            check=True,
        )
        sig_b64 = base64.b64encode(raw_sig_path.read_bytes()).decode("ascii")
    finally:
        if raw_sig_path.exists():
            raw_sig_path.unlink()

    sig_path = kit_resolved / "MANIFEST.sha256.sig"
    sig_path.write_text(sig_b64 + "\n", encoding="utf-8")
    print(f"Signed {len(files)} files -> {manifest_path.name} + {sig_path.name}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate MANIFEST.sha256 and sign it with Ed25519.")
    parser.add_argument("--kit-dir", default=".", help="Path to kit root (default: current directory)")
    parser.add_argument("--key", help="Path to Ed25519 private key PEM (keep outside kit dir)")
    parser.add_argument("--gen-key", help="Generate a new Ed25519 private key at this path")
    parser.add_argument("--pub-out", help="Output path for public key PEM when using --gen-key")
    parser.add_argument("--allow-key-in-kit", action="store_true", help="Override safety check for key inside kit dir")
    args = parser.parse_args()

    if args.gen_key:
        pub = Path(args.pub_out) if args.pub_out else Path(args.kit_dir) / "keys" / "maintainer.pub"
        generate_keypair(Path(args.gen_key), pub)
        if not args.key:
            return

    if not args.key:
        parser.error("Provide --key <private.key> to sign, or --gen-key <private.key> to create a keypair.")

    sign_manifest(Path(args.kit_dir), Path(args.key), allow_key_in_kit=args.allow_key_in_kit)


if __name__ == "__main__":
    main()
