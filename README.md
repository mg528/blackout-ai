# Blackout

*Free, unrestricted AI that runs with your Wi-Fi off.*

**Blackout** (`blackout-ai`) is a self-contained, zero-telemetry kit for running unrestricted open-weight AI models locally and offline on macOS, Linux, and Windows.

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

Pick a model from the menu (or pass `--model <id>`). On first run, the runner downloads the pinned `llama.cpp` runtime and chosen GGUF model, verifies both SHA-256 hashes against `models/catalog.json`, then starts the local server and **automatically opens the chat UI at `http://127.0.0.1:8080`** in your default browser.

The server binds strictly to `127.0.0.1` (localhost only) and serves `ui/index.html` with zero external assets, CDNs, or fonts.

On headless machines or servers, pass `--no-browser` (macOS/Linux) or `-NoBrowser` (Windows) to skip auto-opening the browser; then open the printed URL yourself (or over an SSH tunnel). If no browser can be opened, Blackout simply prints the URL and keeps running.

### Common Flags
- `./run.sh --list` — list all verified models and local `.gguf` files
- `./run.sh --model dolphin3-llama3.2-3b` — run a specific model directly
- `./run.sh --offline --model dolphin3-llama3.2-3b` — strict air-gapped mode (never touches the network)
- `./run.sh --port 9090 --ctx 16384` — custom localhost port and context size
- `./run.sh --gpu-layers 0` — force CPU-only inference
- `./run.sh --no-browser` — don't auto-open the browser (headless servers)
- `.\run.ps1 -NoBrowser` — Windows equivalent

---

## Built-in Agents (Free, Local Multi-Agent Workflows)

The chat UI includes an **Agents** sidebar with five preloaded workflow agents. Click one to switch instantly; each agent loads its own tailored system instructions, temperature, and four starter prompts, and keeps its own chat history:

| Agent | Best for | Default temperature |
| --- | --- | --- |
| **General** | Unrestricted everyday assistant: direct, helpful, no preachiness | 0.7 |
| **Coder** | Senior software engineer: clean code, debugging, architecture, shell scripts | 0.3 |
| **Field & Survival** | Off-grid & crisis specialist: water, power, comms, shelter, first-aid triage, mechanical repair | 0.4 |
| **Writer & Strategist** | Copywriting, design direction, positioning, essays, business/legal drafts | 0.75 |
| **Research & Analyst** | Structured breakdowns, first-principles analysis, comparisons, math & logic | 0.4 |

- **+ New Agent** opens a builder where you can create unlimited custom agents (name, icon, short description, system instructions, temperature, and starter prompts), and edit any agent.
- Custom agents can be deleted; built-in agents can be edited and restored with **Reset agent to defaults**.
- **New chat** (or **Clear Chat**) clears only the active agent's conversation.
- Agents, settings, and chat histories are saved in your browser's `localStorage` on this device only. Nothing is uploaded, and everything works fully offline.
- The sidebar collapses into an **Agents** drawer on narrow screens.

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
python3 scripts/package_p2p.py /path/to/blackout-ai -o blackout-ai-v1.torrent --name blackout-ai-v1
```

Load the generated `.torrent` in any BitTorrent client (qBittorrent, Transmission, aria2) to begin seeding over public trackers + DHT.

### Mirror on IPFS
```bash
ipfs add -r --cid-version=1 /path/to/blackout-ai
```

---

## Build an Air-Gapped USB / microSD Kit ("Sneakernet")

Bundle the kit, OS runtime binaries, and verified GGUF weights into a single folder ready for a USB drive or microSD card:

```bash
chmod +x scripts/build_offline_bundle.sh
./scripts/build_offline_bundle.sh \
  --out /path/to/usb/blackout-offline \
  --model dolphin3-llama3.2-3b \
  --model qwen3.5-9b-abliterated \
  --platform all
```

On any air-gapped computer, plug in the drive and run `./run.sh --offline` (macOS/Linux) or `.\run.ps1 -Offline` (Windows).

---

## Project Layout

```text
blackout-ai/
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
│   └── index.html                # Self-contained offline chat UI with built-in Agents
└── scripts/
    ├── sign.py                   # Manifest builder & Ed25519 signer
    ├── verify.py                 # Signature, file, and GGUF verifier
    ├── package_p2p.py            # Pure-Python .torrent & magnet generator
    └── build_offline_bundle.sh   # Air-gapped USB / microSD bundle builder
```

---

## Source

Blackout is open source: [github.com/mg528/blackout-ai](https://github.com/mg528/blackout-ai)
