# Open AI Kit

A self-contained, zero-telemetry kit for running unrestricted open-weight AI models locally and offline on macOS, Linux, and Windows.

No accounts. No cloud APIs. No telemetry. Every binary, model weight file, and kit script is verified by exact SHA-256 and Ed25519 cryptographic signatures.

---

## Quickstart

### macOS / Linux
```bash
chmod +x run.sh
./run.sh
```

### Windows (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File .\run.ps1
```

(If script execution is already allowed on your PC, `.\run.ps1` works too.)

Pick a model from the menu (or pass `--model <id>`). On first run, the runner downloads the pinned `llama.cpp` runtime and chosen GGUF model, verifies both SHA-256 hashes against `models/catalog.json`, then serves the local chat UI at **`http://127.0.0.1:8080`** (open that address in your browser).

The server binds strictly to `127.0.0.1` (localhost only) and serves `ui/index.html` with zero external assets, CDNs, or fonts.

### Common Flags
- `./run.sh --list` — list all verified models and local `.gguf` files
- `./run.sh --model dolphin3-llama3.2-3b` — run a specific model directly
- `./run.sh --offline --model dolphin3-llama3.2-3b` — strict air-gapped mode (never touches the network)
- `./run.sh --port 9090 --ctx 16384` — custom localhost port and context size
- `./run.sh --gpu-layers 0` — force CPU-only inference

---

## Hardware Tiers

See [MODELS.md](MODELS.md) for the full table of verified URLs, exact byte sizes, and SHA-256 digests.

| Tier | Target Hardware | Included Models | Download Size |
| --- | --- | --- | --- |
| **Pocket** | Phones, Raspberry Pi, older 8 GB laptops | `dolphin3-llama3.2-3b`, `qwen3.5-4b-abliterated`, `qwen3.5-4b-official` | 2.0–2.7 GB |
| **Laptop** | 16 GB laptops, Apple Silicon Macs, 8–12 GB GPUs | `dolphin3-llama3.1-8b`, `hermes3-llama3.1-8b`, `qwen3.5-9b-abliterated`, `qwen3.5-9b-official` | 4.9–5.7 GB |
| **Workstation** | 32–64 GB+ Macs, 24 GB+ VRAM GPUs | `dolphin-mistral-24b-venice`, `qwen3.8-27b-abliterated`, `hermes4.3-36b`, `qwen3.8-27b-official`, `qwen4-35b-a3b-official` | 14.3–37.3 GB |

---

## Verify Integrity & Signatures

Before running a copy obtained from a mirror, torrent, or USB drive, verify the Ed25519 signature and every file's SHA-256 hash:

```bash
python3 scripts/verify.py --kit-dir .
```

This checks:
1. `MANIFEST.sha256.sig` against `keys/maintainer.pub` (Ed25519)
2. Every file in the kit against `MANIFEST.sha256`
3. Any local `.gguf` models in `models/` against `models/catalog.json`

### Signing Your Own Release
Generate an Ed25519 keypair (keep the private key **outside** the kit folder):
```bash
python3 scripts/sign.py --gen-key ~/maintainer.key --pub-out keys/maintainer.pub
python3 scripts/sign.py --kit-dir . --key ~/maintainer.key
```

---

## P2P Distribution (BitTorrent & IPFS)

### Create a Torrent + Magnet Link
Package the kit (or a full offline bundle with models) using the built-in zero-dependency BitTorrent v1 packager:

```bash
python3 scripts/package_p2p.py /path/to/open-ai-kit -o open-ai-kit-v1.torrent
```

Load the generated `.torrent` in any BitTorrent client (qBittorrent, Transmission, aria2) to begin seeding over public trackers + DHT.

### Mirror on IPFS
```bash
ipfs add -r --cid-version=1 /path/to/open-ai-kit
```

---

## Build an Air-Gapped USB / microSD Kit ("Sneakernet")

Bundle the kit, OS runtime binaries, and verified GGUF weights into a single folder ready for a USB drive or microSD card:

```bash
chmod +x scripts/build_offline_bundle.sh
./scripts/build_offline_bundle.sh \
  --out /path/to/usb/open-ai-offline \
  --model dolphin3-llama3.2-3b \
  --model qwen3.5-9b-abliterated \
  --platform all
```

On any air-gapped computer, plug in the drive and run `./run.sh --offline` (macOS/Linux) or `.\run.ps1 -Offline` (Windows).

---

## Project Layout

```text
open-ai-kit/
├── README.md                     # Documentation
├── MODELS.md                     # Verified model lineup & SHA-256 hashes
├── run.sh                        # macOS / Linux zero-telemetry runner
├── run.ps1                       # Windows PowerShell zero-telemetry runner
├── MANIFEST.sha256               # SHA-256 manifest of all kit files
├── MANIFEST.sha256.sig           # Base64 Ed25519 signature of MANIFEST.sha256
├── keys/
│   └── maintainer.pub            # Ed25519 public key for verification
├── models/
│   └── catalog.json              # Verified model & runtime metadata + SHA-256s
├── ui/
│   └── index.html                # Self-contained offline dark chat UI
└── scripts/
    ├── sign.py                   # Manifest builder & Ed25519 signer
    ├── verify.py                 # Signature, file, and GGUF verifier
    ├── package_p2p.py            # Pure-Python .torrent & magnet generator
    └── build_offline_bundle.sh   # Air-gapped USB / microSD bundle builder
```
