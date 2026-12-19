# Blackout v2 — Verified Open-Weight Model Catalog

*Free, unrestricted AI that runs with your Wi-Fi off.* · [github.com/mg528/blackout-ai](https://github.com/mg528/blackout-ai)

This catalog lists unrestricted / abliterated community builds alongside the latest **official Qwen** open-weight releases. Every model below is an open-weight GGUF file whose download URL, exact byte size, and LFS SHA-256 digest were verified directly against the Hugging Face API on **2026-12-19**.

Before running any model, `run.sh`, `run.ps1`, and `scripts/verify.py` check its SHA-256 hash against `models/catalog.json`. If a single byte does not match, execution halts.

**Latest official Qwen:** As of December 2026 the newest official Qwen open-weight release is **Qwen4-35B-A3B** (published 2026-12-03). Qwen has not released smaller official Qwen4 sizes, so the pocket and laptop tiers use the newest official Qwen models at those sizes (Qwen3.5 4B and Qwen3.5 9B), and the workstation tier also includes the official Qwen3.8 27B.

## Pocket (3B–4B)

Phones, older laptops, Raspberry Pi, and 8 GB RAM machines (~2–3 GB download).

| ID | Model | Params | Quant | Size | Min RAM | License | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `dolphin3-llama3.2-3b` | **Dolphin 3.0 Llama 3.2 3B** | 3B | `Q4_K_M` | 2.02 GB | 6 GB | Llama 3.2 Community License | [Repo](https://huggingface.co/bartowski/Dolphin3.0-Llama3.2-3B-GGUF) |
| `qwen3.5-4b-abliterated` | **Huihui Qwen 3.5 4B Abliterated** | 4B | `Q4_K_M` | 2.71 GB | 6 GB | Apache-2.0 | [Repo](https://huggingface.co/mradermacher/Huihui-Qwen3.5-4B-abliterated-GGUF) |
| `qwen3.5-4b-official` | **Qwen 3.5 4B (Official)** | 4B | `Q4_K_M` | 2.74 GB | 6 GB | Apache-2.0 | [Repo](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF) |

- **dolphin3-llama3.2-3b** (`Dolphin3.0-Llama3.2-3B-Q4_K_M.gguf`, 2,019,382,400 bytes)
  - Type: Uncensored fine-tune (Dolphin 3.0)
  - Notes: Fast general-purpose uncensored 3B model for phones, Raspberry Pi, and older 8GB laptops.
  - URL: https://huggingface.co/bartowski/Dolphin3.0-Llama3.2-3B-GGUF/resolve/main/Dolphin3.0-Llama3.2-3B-Q4_K_M.gguf
  - SHA-256: `5d6d02eeefa1ab5dbf23f97afdf5c2c95ad3d946dc3b6e9ab72e6c1637d54177`
- **qwen3.5-4b-abliterated** (`Huihui-Qwen3.5-4B-abliterated.Q4_K_M.gguf`, 2,707,514,688 bytes)
  - Type: Abliterated (refusal-removed)
  - Notes: High-capability Apache-2.0 4B model with refusal directions abliterated; strong reasoning in ~2.7 GB.
  - URL: https://huggingface.co/mradermacher/Huihui-Qwen3.5-4B-abliterated-GGUF/resolve/main/Huihui-Qwen3.5-4B-abliterated.Q4_K_M.gguf
  - SHA-256: `423f10b6ec2d99c3378143d7cd3b80eb4887b3ed92103103ac59173b404f4f7c`
- **qwen3.5-4b-official** (`Qwen3.5-4B-Q4_K_M.gguf`, 2,740,937,888 bytes)
  - Type: Official Qwen open-weight release (stock, unmodified)
  - Notes: Latest official small Qwen release (Qwen3.5 lineup; Qwen4 shipped only the 35B-A3B open model). Unsloth GGUF conversion of Qwen/Qwen3.5-4B.
  - URL: https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/main/Qwen3.5-4B-Q4_K_M.gguf
  - SHA-256: `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`

## Laptop (7B–14B)

Everyday 16 GB laptops, Apple Silicon Macs, and 8–12 GB consumer GPUs (~5–6 GB download).

| ID | Model | Params | Quant | Size | Min RAM | License | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `dolphin3-llama3.1-8b` | **Dolphin 3.0 Llama 3.1 8B** | 8B | `Q4_K_M` | 4.92 GB | 12 GB | Llama 3.1 Community License | [Repo](https://huggingface.co/dphn/Dolphin3.0-Llama3.1-8B-GGUF) |
| `hermes3-llama3.1-8b` | **Nous Hermes 3 Llama 3.1 8B** | 8B | `Q4_K_M` | 4.92 GB | 12 GB | Llama 3.1 Community License | [Repo](https://huggingface.co/NousResearch/Hermes-3-Llama-3.1-8B-GGUF) |
| `qwen3.5-9b-abliterated` | **Huihui Qwen 3.5 9B Abliterated** | 9B | `Q4_K_M` | 5.63 GB | 12 GB | Apache-2.0 | [Repo](https://huggingface.co/mradermacher/Huihui-Qwen3.5-9B-abliterated-GGUF) |
| `qwen3.5-9b-official` | **Qwen 3.5 9B (Official)** | 9B | `Q4_K_M` | 5.68 GB | 12 GB | Apache-2.0 | [Repo](https://huggingface.co/unsloth/Qwen3.5-9B-GGUF) |

- **dolphin3-llama3.1-8b** (`Dolphin3.0-Llama3.1-8B-Q4_K_M.gguf`, 4,920,745,856 bytes)
  - Type: Uncensored fine-tune (Dolphin 3.0)
  - Notes: Official Dolphin 3.0 8B GGUF. Strong daily driver for 16GB laptops and 8GB GPUs.
  - URL: https://huggingface.co/dphn/Dolphin3.0-Llama3.1-8B-GGUF/resolve/main/Dolphin3.0-Llama3.1-8B-Q4_K_M.gguf
  - SHA-256: `4c001f29d4edbd9327a6df8e16e2b7907a64e0e31b0a7abe9c779a96773f304e`
- **hermes3-llama3.1-8b** (`Hermes-3-Llama-3.1-8B.Q4_K_M.gguf`, 4,920,733,824 bytes)
  - Type: Steerable / neutral open fine-tune (Nous Research)
  - Notes: Official Nous Research GGUF with strong instruction following, tool use, and minimal refusals.
  - URL: https://huggingface.co/NousResearch/Hermes-3-Llama-3.1-8B-GGUF/resolve/main/Hermes-3-Llama-3.1-8B.Q4_K_M.gguf
  - SHA-256: `d4403ce5a6e930f4c2509456388c20d633a15ff08dd52ef3b142ff1810ec3553`
- **qwen3.5-9b-abliterated** (`Huihui-Qwen3.5-9B-abliterated.Q4_K_M.gguf`, 5,627,045,248 bytes)
  - Type: Abliterated (refusal-removed)
  - Notes: Top-downloaded 9B abliterated Qwen 3.5 build; great coding, writing, and analysis on 16GB machines.
  - URL: https://huggingface.co/mradermacher/Huihui-Qwen3.5-9B-abliterated-GGUF/resolve/main/Huihui-Qwen3.5-9B-abliterated.Q4_K_M.gguf
  - SHA-256: `ea1858ef4dc4b648b8dbb44612962a0333e945060dd0545ac0f28d7c4416e4b3`
- **qwen3.5-9b-official** (`Qwen3.5-9B-Q4_K_M.gguf`, 5,680,522,464 bytes)
  - Type: Official Qwen open-weight release (stock, unmodified)
  - Notes: Latest official ~9B Qwen release (Qwen3.5 lineup). Unsloth GGUF conversion of Qwen/Qwen3.5-9B.
  - URL: https://huggingface.co/unsloth/Qwen3.5-9B-GGUF/resolve/main/Qwen3.5-9B-Q4_K_M.gguf
  - SHA-256: `03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8`

## Workstation (24B–70B)

32–64 GB+ unified-memory Macs and 24 GB+ VRAM GPU workstations (~14–37 GB download).

| ID | Model | Params | Quant | Size | Min RAM | License | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `dolphin-mistral-24b-venice` | **Dolphin Mistral 24B Venice Edition** | 24B | `Q4_K_M` | 14.33 GB | 24 GB | Apache-2.0 | [Repo](https://huggingface.co/bartowski/cognitivecomputations_Dolphin-Mistral-24B-Venice-Edition-GGUF) |
| `qwen3.8-27b-abliterated` | **Huihui Qwen 3.8 27B Abliterated** | 27B | `UD-DW-Q4_K_M` | 16.55 GB | 24 GB | Apache-2.0 | [Repo](https://huggingface.co/huihui-ai/Huihui-Qwen3.8-27B-abliterated-GGUF) |
| `hermes4.3-36b` | **Nous Hermes 4.3 36B** | 36B | `Q4_K_M` | 21.76 GB | 32 GB | Apache-2.0 | [Repo](https://huggingface.co/NousResearch/Hermes-4.3-36B-GGUF) |
| `qwen3.8-27b-official` | **Qwen 3.8 27B (Official)** | 27B | `Q4_K_M` | 17.44 GB | 24 GB | Apache-2.0 | [Repo](https://huggingface.co/bartowski/Qwen3.8-27B-GGUF) |
| `qwen4-35b-a3b-official` | **Qwen4 35B-A3B (Official, latest Qwen release)** | 35B-A3B (MoE) | `Q4_K_M` | 37.31 GB | 48 GB | Apache-2.0 | [Repo](https://huggingface.co/bartowski/Qwen4-35B-A3B-GGUF) |

- **dolphin-mistral-24b-venice** (`cognitivecomputations_Dolphin-Mistral-24B-Venice-Edition-Q4_K_M.gguf`, 14,333,909,376 bytes)
  - Type: Uncensored fine-tune (Venice Edition)
  - Notes: Widely trusted uncensored 24B Mistral Small 3 fine-tune; fits comfortably on 24GB GPUs or 32GB Macs.
  - URL: https://huggingface.co/bartowski/cognitivecomputations_Dolphin-Mistral-24B-Venice-Edition-GGUF/resolve/main/cognitivecomputations_Dolphin-Mistral-24B-Venice-Edition-Q4_K_M.gguf
  - SHA-256: `2740d59cb0de4136b960f608778e657f30294922bf59f145eadbdf7850127392`
- **qwen3.8-27b-abliterated** (`Huihui-Qwen3.8-27B-abliterated-UD-DW-Q4_K_M.gguf`, 16,551,316,384 bytes)
  - Type: Abliterated (refusal-removed)
  - Notes: Flagship abliterated 27B Qwen 3.8 dynamic quant; near-frontier reasoning on 32GB+ unified memory or 24GB+ VRAM.
  - URL: https://huggingface.co/huihui-ai/Huihui-Qwen3.8-27B-abliterated-GGUF/resolve/main/Huihui-Qwen3.8-27B-abliterated-UD-DW-Q4_K_M.gguf
  - SHA-256: `0c7cfe3060493485bb9a6a51195897b0c1d347a49929206adb9a52170183ea03`
- **hermes4.3-36b** (`hermes-4_3_36b-Q4_K_M.gguf`, 21,762,145,216 bytes)
  - Type: Steerable / neutral open fine-tune (Nous Research)
  - Notes: Official Nous Research 36B heavyweight for 32GB–64GB Macs and multi-GPU workstations.
  - URL: https://huggingface.co/NousResearch/Hermes-4.3-36B-GGUF/resolve/main/hermes-4_3_36b-Q4_K_M.gguf
  - SHA-256: `17823599694fa3503ef54bf748d5078c6ce881f4d01616cafa255dc05d215a08`
- **qwen3.8-27b-official** (`Qwen3.8-27B-Q4_K_M.gguf`, 17,442,399,968 bytes)
  - Type: Official Qwen open-weight release (stock, unmodified)
  - Notes: Latest official dense 27B Qwen release before Qwen4. Bartowski imatrix GGUF conversion of Qwen/Qwen3.8-27B.
  - URL: https://huggingface.co/bartowski/Qwen3.8-27B-GGUF/resolve/main/Qwen3.8-27B-Q4_K_M.gguf
  - SHA-256: `880a52af8317974f7b4b064a6bc29ff49e188b91aa218e08eea3078b6b1cc673`
- **qwen4-35b-a3b-official** (`Qwen4-35B-A3B-Q4_K_M.gguf`, 37,308,182,816 bytes)
  - Type: Official Qwen open-weight release (stock, unmodified)
  - Notes: Newest official Qwen open-weight release (Dec 3, 2026): 35B mixture-of-experts with 3B active plus n-gram embeddings. Single-file Bartowski imatrix GGUF of Qwen/Qwen4-35B-A3B. Needs ~48 GB RAM / unified memory or a large-VRAM GPU plus system RAM.
  - URL: https://huggingface.co/bartowski/Qwen4-35B-A3B-GGUF/resolve/main/Qwen4-35B-A3B-Q4_K_M.gguf
  - SHA-256: `e460b427a02773d2efb8f7c267460763333991ef46fb7e6db632894f7a2da3e7`

## Vision Models (Offline Image Understanding)

These multimodal models can look at photos, screenshots, diagrams, and scanned documents you attach in the chat. Each one downloads two verified files: the model itself and a vision projector (`mmproj`). `run.sh` / `run.ps1` download and verify both, then start the engine with `--mmproj`.

| ID | Model | Tier | Params | Quant | Size | + Projector | Min RAM | License | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `gemma3-4b-vision` | **Gemma 3 4B Vision (Multimodal)** | Pocket | 4B | `Q4_K_M` | 2.49 GB | 0.85 GB | 8 GB | Gemma License | [Repo](https://huggingface.co/ggml-org/gemma-3-4b-it-GGUF) |
| `qwen3-vl-8b-vision` | **Qwen 3 VL 8B Vision (Multimodal)** | Laptop | 8B | `Q4_K_M` | 5.03 GB | 1.16 GB | 12 GB | Apache-2.0 | [Repo](https://huggingface.co/unsloth/Qwen3-VL-8B-Instruct-GGUF) |

- **gemma3-4b-vision** (`gemma-3-4b-it-Q4_K_M.gguf`, 2,489,757,856 bytes)
  - Type: Official Multimodal Vision (Image + Text)
  - Notes: Compact offline vision model for 8 GB+ machines. Drop in photos of engine parts, circuit boards, manuals, or documents with zero internet.
  - URL: https://huggingface.co/ggml-org/gemma-3-4b-it-GGUF/resolve/main/gemma-3-4b-it-Q4_K_M.gguf
  - SHA-256: `882e8d2db44dc554fb0ea5077cb7e4bc49e7342a1f0da57901c0802ea21a0863`
  - Vision projector: `mmproj-gemma-3-4b-it-f16.gguf` (851,251,104 bytes)
  - Projector URL: https://huggingface.co/ggml-org/gemma-3-4b-it-GGUF/resolve/main/mmproj-model-f16.gguf
  - Projector SHA-256: `8c0fb064b019a6972856aaae2c7e4792858af3ca4561be2dbf649123ba6c40cb`
- **qwen3-vl-8b-vision** (`Qwen3-VL-8B-Instruct-Q4_K_M.gguf`, 5,027,785,568 bytes)
  - Type: Official Multimodal Vision (Image + Text)
  - Notes: High-accuracy Apache-2.0 offline vision model for laptops. Excels at OCR, diagrams, schematics, photos, and visual troubleshooting off-grid.
  - URL: https://huggingface.co/unsloth/Qwen3-VL-8B-Instruct-GGUF/resolve/main/Qwen3-VL-8B-Instruct-Q4_K_M.gguf
  - SHA-256: `108e7ff92b78eefd3db4741885104acba514255c11b617d3c7b197a5f46efe89`
  - Vision projector: `mmproj-Qwen3-VL-8B-Instruct-F16.gguf` (1,159,030,336 bytes)
  - Projector URL: https://huggingface.co/unsloth/Qwen3-VL-8B-Instruct-GGUF/resolve/main/mmproj-F16.gguf
  - Projector SHA-256: `d406d03ebabefdef86a2c86bf0c1b65f9e046f7a81c218f25de4931b46a07fc4`

Run one with `./run.sh --model gemma3-4b-vision` (8 GB+ machines) or `./run.sh --model qwen3-vl-8b-vision` (12 GB+ machines).

## Adding Your Own Models

Drop any `.gguf` file into `models/`. To verify it automatically, add an entry with its exact `size_bytes` and `sha256` to `models/catalog.json` and re-sign the kit with `scripts/sign.py`.
