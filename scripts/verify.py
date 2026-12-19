#!/usr/bin/env python3
"""
Blackout (blackout-ai) — Cryptographic Signature, Manifest & Model Verifier.
Verifies:
  1. Ed25519 signature (MANIFEST.sha256.sig) against keys/maintainer.pub
  2. SHA-256 hash of every kit file listed in MANIFEST.sha256
  3. Any downloaded .gguf files in models/ (or --model <path>) against models/catalog.json
"""

import argparse
import base64
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(1 << 20)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def verify_signature(manifest_path: Path, sig_path: Path, pub_key: Path) -> bool:
    if not manifest_path.is_file():
        print(f"FAIL: Missing manifest {manifest_path}", file=sys.stderr)
        return False
    if not sig_path.is_file():
        print(f"FAIL: Missing signature {sig_path}", file=sys.stderr)
        return False
    if not pub_key.is_file():
        print(f"FAIL: Missing public key {pub_key}", file=sys.stderr)
        return False

    try:
        sig_bytes = base64.b64decode(sig_path.read_text(encoding="utf-8").strip(), validate=True)
    except Exception as exc:
        print(f"FAIL: Signature is not valid base64: {exc}", file=sys.stderr)
        return False

    with tempfile.NamedTemporaryFile(delete=False) as tmp:
        tmp.write(sig_bytes)
        raw_sig_path = Path(tmp.name)

    try:
        res = subprocess.run(
            [
                "openssl",
                "pkeyutl",
                "-verify",
                "-pubin",
                "-inkey",
                str(pub_key),
                "-rawin",
                "-in",
                str(manifest_path),
                "-sigfile",
                str(raw_sig_path),
            ],
            capture_output=True,
            text=True,
        )
    finally:
        if raw_sig_path.exists():
            raw_sig_path.unlink()

    if res.returncode == 0:
        print(f"OK:   Ed25519 signature valid ({pub_key.name})")
        return True

    print(f"FAIL: Ed25519 signature verification failed: {res.stderr.strip() or res.stdout.strip()}", file=sys.stderr)
    return False


def verify_manifest_hashes(kit_dir: Path, manifest_path: Path) -> bool:
    ok = True
    checked = 0
    for line_no, raw in enumerate(manifest_path.read_text(encoding="utf-8").splitlines(), 1):
        line = raw.strip()
        if not line:
            continue
        parts = line.split("  ", 1)
        if len(parts) != 2:
            print(f"FAIL: Malformed manifest line {line_no}: {line}", file=sys.stderr)
            return False
        expected_hash, rel_path = parts
        target = kit_dir / rel_path
        if not target.is_file():
            print(f"FAIL: Missing file listed in manifest: {rel_path}", file=sys.stderr)
            ok = False
            continue
        actual_hash = sha256_file(target)
        if actual_hash != expected_hash:
            print(f"FAIL: Tampered file {rel_path}", file=sys.stderr)
            print(f"      Expected: {expected_hash}", file=sys.stderr)
            print(f"      Actual:   {actual_hash}", file=sys.stderr)
            ok = False
        else:
            checked += 1

    if ok:
        print(f"OK:   All {checked} kit files match MANIFEST.sha256")
    return ok


def verify_models(kit_dir: Path, model_path: Path | None = None) -> bool:
    catalog_path = kit_dir / "models" / "catalog.json"
    if not catalog_path.is_file():
        print(f"FAIL: Missing catalog {catalog_path}", file=sys.stderr)
        return False

    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    by_filename = {m["filename"]: m for m in catalog["models"]}

    targets: list[Path] = []
    if model_path is not None:
        if not model_path.is_file():
            print(f"FAIL: Model file not found: {model_path}", file=sys.stderr)
            return False
        targets = [model_path]
    else:
        models_dir = kit_dir / "models"
        if models_dir.is_dir():
            targets = sorted(models_dir.glob("*.gguf"))

    if not targets:
        print("INFO: No local .gguf files found in models/ to verify.")
        return True

    ok = True
    for g in targets:
        entry = by_filename.get(g.name)
        if not entry:
            print(f"WARN: {g.name} is not in models/catalog.json (custom model; skipped hash check)")
            continue
        actual_size = g.stat().st_size
        if actual_size != entry["size_bytes"]:
            print(
                f"FAIL: Size mismatch for {g.name}: expected {entry['size_bytes']} bytes, got {actual_size}",
                file=sys.stderr,
            )
            ok = False
            continue
        actual_sha = sha256_file(g)
        if actual_sha != entry["sha256"]:
            print(f"FAIL: SHA-256 mismatch for {g.name}", file=sys.stderr)
            print(f"      Expected: {entry['sha256']}", file=sys.stderr)
            print(f"      Actual:   {actual_sha}", file=sys.stderr)
            ok = False
        else:
            print(f"OK:   Model {g.name} matches catalog.json SHA-256")
    return ok


def main() -> None:
    parser = argparse.ArgumentParser(description="Verify Blackout Ed25519 signature, file hashes, and GGUF models.")
    parser.add_argument("--kit-dir", default=".", help="Path to kit root (default: current directory)")
    parser.add_argument("--pub", help="Path to Ed25519 public key PEM (default: <kit-dir>/keys/maintainer.pub)")
    parser.add_argument("--model", help="Optional specific .gguf file to verify against catalog.json")
    parser.add_argument("--skip-sig", action="store_true", help="Skip Ed25519 signature check (hash check only)")
    args = parser.parse_args()

    kit_dir = Path(args.kit_dir).resolve()
    manifest_path = kit_dir / "MANIFEST.sha256"
    sig_path = kit_dir / "MANIFEST.sha256.sig"
    pub_key = Path(args.pub).resolve() if args.pub else kit_dir / "keys" / "maintainer.pub"

    all_ok = True
    if not args.skip_sig:
        if not verify_signature(manifest_path, sig_path, pub_key):
            all_ok = False
    if not verify_manifest_hashes(kit_dir, manifest_path):
        all_ok = False
    if not verify_models(kit_dir, Path(args.model).resolve() if args.model else None):
        all_ok = False

    if not all_ok:
        print("VERIFICATION FAILED.", file=sys.stderr)
        sys.exit(1)

    print("VERIFICATION PASSED.")


if __name__ == "__main__":
    main()
