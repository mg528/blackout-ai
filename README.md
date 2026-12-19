# Blackout v2

*Free, unrestricted AI that runs with your Wi-Fi off.*

**Blackout** (`blackout-ai`) is a self-contained, zero-telemetry kit for running unrestricted open-weight AI models locally and offline on macOS, Linux, and Windows. Version 2 adds a beginner-friendly app with built-in agents, a private file brain, offline vision, voice, click-to-approve workspace tools with live app previews, local memory, Wi-Fi/hotspot sharing, and an offline **Maps & Nav** tab with GPS and a no-satellite sun compass.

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
- `./run.sh --lan` — share Blackout with phones on your Wi-Fi or hotspot (Windows: `.\run.ps1 -Lan`)
- `./run.sh --model gemma3-4b-vision` — run a vision model so Blackout can understand images
- `./run.sh --no-browser` — don't auto-open the browser (headless servers)
- `.\run.ps1 -NoBrowser` — Windows equivalent

---

## The Blackout App (Chat + Maps & Nav)

Running `./run.sh` opens the Blackout app in your browser at `http://127.0.0.1:8080`. It has two tabs: **Chat** and **Maps & Nav** (a bottom bar on phones). Everything is one self-contained file with zero external fonts, CDNs, or network calls, and it can be installed as an app (PWA) on desktop and phones.

### Built-in Agents

The **Agents** sidebar has six ready-made agents. Click one to switch; each keeps its own instructions, temperature, starter prompts, and chat history:

| Agent | Best for | Default temperature |
| --- | --- | --- |
| **General** | Everyday assistant: direct, helpful, no preachiness | 0.7 |
| **Coder** | Code, debugging, and building apps that open in a live preview | 0.3 |
| **Field & Survival** | Off-grid & emergency help: water, power, comms, shelter, first aid | 0.4 |
| **Writer & Strategist** | Copywriting, essays, business/legal drafts, strategy | 0.75 |
| **Research & Analyst** | Structured breakdowns, comparisons, math, document analysis | 0.4 |
| **Navigator** | Routes, bearings, map reading, finding direction without satellites | 0.3 |

- **+ New Agent** creates unlimited custom agents (name, icon, description, instructions, temperature, starter prompts). Double-click an agent to edit it.
- **Export** saves the current agent as a `<name>.blackout-agent.json` pack; **Import** loads a pack someone shared with you.
- **Reset agent to defaults** restores a built-in agent.

### Private File Brain & Offline Vision
Click the 📎 paperclip (or drag and drop) to attach files. Documents (`.pdf`, `.txt`, `.md`, `.csv`, `.json`, code files) are read locally by Blackout and the relevant sections are given to the AI — nothing is uploaded anywhere. Images (`.png`, `.jpg`, `.webp`) show a thumbnail and are sent to a vision model; start one with `./run.sh --model gemma3-4b-vision` or `--model qwen3-vl-8b-vision`.

### Workspace Tools & Live App Preview
Turn on **Workspace Tools (asks you first)** in Settings. Agents can then propose actions in your local `workspace/` folder — build an app, write/read/list files, run a short Python script, or analyze a CSV — and each one appears as an **Approve & Run / Decline** card. Nothing runs until you approve, and paths can never leave `workspace/`. When the Coder builds an app with `scaffold_app`, it opens automatically in the **Live App Preview** panel (**Open in New Tab**, reload, close). The **Apps** button lists every app you have built.

### Voice
The 🎤 mic button lets you speak your message, and 🔊 reads replies aloud, using your browser/device's built-in speech features (or local whisper/piper if installed).

### Local Memory
The **Memory** panel stores facts you want every agent to remember (your name, family, projects, preferences, location). They are added to every agent's instructions. Memory stays on this device and you can delete any item.

### Share on Wi-Fi
Start with `./run.sh --lan` (Windows: `.\run.ps1 -Lan`), then click **Share on Wi-Fi**. Blackout shows a QR code and link; phones on the same Wi-Fi or hotspot scan it and use Blackout from their browser. No internet needed.

### Maps & Nav (offline navigation)
- Built-in offline world map (pan, zoom, click to drop a pin) with 100 built-in places: major cities and airports.
- **From → To** directions with searchable places, typed coordinates (`39.74, -104.99`), category filters (Cities, Airports, Medical, My POIs, Recent), **Recent Destinations**, and custom POIs.
- **Locate Me (GPS)** uses your device's GPS — satellites are receive-only and need no internet — and falls back to a USB GPS via gpsd.
- The route card shows distance, compass bearing, and Walk/Bike/Drive ETA, draws the route, and offers **Ask Navigator Agent about this route**. With a local OSRM or Valhalla road router running, routes follow roads; otherwise Blackout gives a direct compass route.
- **No-Satellite Sun Compass** uses your device clock and location to show the Sun's direction and altitude, so you can find True North with zero satellites.
- Optional street-level map packs can be downloaded while online with `./scripts/download_map.sh`.

---

## Hardware Tiers

See [MODELS.md](MODELS.md) for the full table of verified URLs, exact byte sizes, and SHA-256 digests.

| Tier | Target Hardware | Included Models | Download Size |
| --- | --- | --- | --- |
| **Pocket** | Phones, Raspberry Pi, older 8 GB laptops | `dolphin3-llama3.2-3b`, `qwen3.5-4b-abliterated`, `qwen3.5-4b-official`, `gemma3-4b-vision` (vision) | 2.0–2.7 GB (+0.85 GB vision projector) |
| **Laptop** | 16 GB laptops, Apple Silicon Macs, 8–12 GB GPUs | `dolphin3-llama3.1-8b`, `hermes3-llama3.1-8b`, `qwen3.5-9b-abliterated`, `qwen3.5-9b-official`, `qwen3-vl-8b-vision` (vision) | 4.9–5.7 GB (+1.16 GB vision projector) |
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
python3 scripts/package_p2p.py /path/to/blackout-ai -o blackout-ai-v2.torrent --name blackout-ai-v2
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

`text
blackout-ai/
├── README.md                     # Documentation
├── MODELS.md                     # Verified model lineup & SHA-256 hashes (incl. 2 vision models)
├── run.sh                        # macOS / Linux zero-telemetry runner
├── run.ps1                       # Windows PowerShell zero-telemetry runner
├── MANIFEST.sha256               # SHA-256 manifest of all kit files
├── MANIFEST.sha256.sig           # Base64 Ed25519 signature of MANIFEST.sha256
├── keys/
│   └── maintainer.pub            # Ed25519 public key for verification
├── models/
│   └── catalog.json              # Verified model & runtime metadata + SHA-256s
├── ui/
│   └── index.html                # Self-contained offline app: Chat, Agents, Maps & Nav (PWA)
├── workspace/                    # Created on first run: files & apps made by Workspace Tools
├── maps/                         # Created on first run: optional offline map packs
└── scripts/
    ├── blackout_server.py        # Local companion server: UI, file brain, tools, previews, GPS, routing, LAN
    ├── download_map.sh           # Download optional street-level offline map packs
    ├── sign.py                   # Manifest builder & Ed25519 signer
    ├── verify.py                 # Signature, file, and GGUF verifier
    ├── package_p2p.py            # Pure-Python .torrent & magnet generator
    └── build_offline_bundle.sh   # Air-gapped USB / microSD bundle builder
`

---

## Source

Blackout is open source: [github.com/mg528/blackout-ai](https://github.com/mg528/blackout-ai)
