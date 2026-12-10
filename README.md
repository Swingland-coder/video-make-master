<div align="center">

# video-make-master

**Turn articles, PDFs, talks and screen recordings into narrated videos — driven by your AI agent.**

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md)

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Node ≥ 18.18](https://img.shields.io/badge/node-%E2%89%A518.18-brightgreen)](package.json)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![Tests](https://img.shields.io/badge/tests-node%3Atest-informational)](tests/)

</div>

<!--
  HERO DEMO — add before launch:
  <p align="center"><img src="docs/demo.gif" width="720" alt="video-make-master demo"></p>
  and a 60–90 s video in the GitHub Release assets.
  Use footage you generated yourself. Never commit a client's finished film.
-->

video-make-master is an **Agent Skill**: a `SKILL.md` your coding agent reads, plus a small CLI (`vw`) that does the deterministic work — text-to-speech, timeline compilation, frame review, rendering. You describe the video you want; the agent writes a beat-by-beat script; `vw` turns it into an MP4.

The core rule: **the script is the only thing you edit, and you never write a timestamp.** `vw build` measures the real narration audio and derives every anchor, subtitle and transition from it.

---

## What it makes

| Mode | Input | Output | Script file |
|---|---|---|---|
| **Explainer** 讲解 | article, PDF, talk track (+ images) | narrated explainer video, 19 shot types | `script.json` |
| **Cut** 剪辑 | raw footage (launch event, vlog, recording) | highlight reel: clips + effects + key-point cards + beat-synced piano | `cut.json` |
| **Commentary** 评述剪辑 | talk / keynote / interview recording | 3–5 min narrated commentary: argument chain + verbatim quotes + graphics over the original footage | `talk.json` |
| **Demo** 场景演示 | app / web screen recordings | product video: real UI in motion, camera moves, 5 narrative skeletons, 9:16 by default | `demo.json` |

All four accept `aspect` (`16:9` / `9:16` / `1:1` / `4:5` / `3:4`), render at 30 fps with Remotion, and end with the right music attribution.

---

## Quick start

```bash
git clone https://github.com/Swingland-coder/video-make-master.git
cd video-make-master
./install.sh                      # → ~/.agents/skills/video-make-master
# or target your agent explicitly:
./install.sh ~/.claude/skills/video-make-master
```

`install.sh` installs Node dependencies, downloads the music + font (SHA256-verified), and checks external tools. Then:

```bash
export OPENAI_API_KEY=sk-...      # any OpenAI-compatible endpoint, see docs/CONFIGURATION.md
node ~/.agents/skills/video-make-master/bin/vw.mjs doctor
```

If `doctor` is green, talk to your agent:

> 把 `./article.md` 做成 90 秒讲解视频
>
> *“Turn `./article.md` into a 90-second explainer video.”*

The agent runs the three stages itself:

```bash
vw init article.md ./my-video      # extract text + images
vw annotate ./my-video             # vision model labels each image
#    … agent writes ./my-video/script.json …
vw check ./my-video                # hard validation — ✗ must be zero
vw build ./my-video                # TTS per beat → timeline.json from real audio durations
vw snap  ./my-video                # contact sheet of every beat
vw see   ./my-video                # vision model reviews the frames → review.json
vw render ./my-video               # ./my-video/out/final.mp4
```

Tip: `alias vw="node ~/.agents/skills/video-make-master/bin/vw.mjs"`.

---

## How it works

```mermaid
flowchart TD
  A[Source: PDF / MD / footage / screen recording] --> B[vw init / footage / screens<br/>extract text, images, OCR, events]
  B --> C[Agent writes one script file<br/>script.json · cut.json · talk.json · demo.json]
  C --> D{vw check<br/>hard rules}
  D -- ✗ --> C
  D -- ✓ --> E[vw build / cut / talk / demo<br/>TTS → real durations → timeline.json]
  E --> F[vw snap → contact.jpg]
  F --> G[vw see → review.json<br/>vision model finds overlap, clipping, off-topic frames]
  G -- problems --> C
  G -- clean --> H[vw render → out/final.mp4]
```

Why it holds together:

- **One source of truth.** The agent writes *what to say, in what order, with which shot* — never a timecode. `vw build` measures the narration and computes anchors, subtitle blocks and transition overlaps.
- **Validation is not advisory.** `vw check` refuses unknown shots, wrong argument types, `anchor`/`marks` that are not in the narration, numbers and `sourceRefs` that are not in the source text, page numbers on screen, three identical shots in a row, more than two whip/flash transitions.
- **The model reviews its own frames.** `vw snap` renders the settled frame of every beat; `vw see` asks a vision model to flag overlap, clipping, occlusion and off-topic frames before you spend time on a full render.
- **Taste is encoded, not improvised.** Screen text is a ≤12-character distillation, never a copy of the narration. Architecture stacks up, loops rotate, convergence flows — the picture carries meaning.

---

## Requirements

| | Needed for | Notes |
|---|---|---|
| Node.js ≥ 18.18 (20 LTS recommended) | everything | `fetch`, `AbortSignal.timeout` |
| ffmpeg + ffprobe | everything | needs `libx264`, `libfreetype` (drawtext) |
| Python 3.9+ with `numpy`, `Pillow` | everything | `pip3 install -r requirements.txt` |
| `pdfplumber`, `pypdfium2` | `vw init` on PDFs | optional otherwise |
| TTS engine | narrated modes | macOS `say` by default; **any CLI TTS** via `tts.engine: command` (edge-tts, piper, OpenAI TTS…) |
| swiftc + macOS Vision | `vw footage`, `vw screens` | burned-in-subtitle OCR; **explainer mode does not need it** |
| Chrome Headless Shell | `vw render`, `vw snap` | downloaded automatically by Remotion on first render (~140 MB, into the current directory's `node_modules/.remotion/`) |
| An OpenAI-compatible endpoint (vision + text) | `annotate`, `see`, `footage` | `build`, `cut`, `talk`, `demo`, `snap`, `render` need no model |

**Platform support**

| | Explainer | Cut / Commentary / Demo |
|---|---|---|
| macOS | ✅ full | ✅ full |
| Linux | ✅ with `tts.engine: command` | ⚠️ OCR unavailable — `footage`/`screens` need macOS Vision today (see [Roadmap](docs/ROADMAP.md)) |
| Windows | ⚠️ untested (use WSL) | ⚠️ untested |

---

## Configuration

Three layers, last one wins: `config.json` (defaults) → `config.local.json` (gitignored) → environment variables.

```bash
export VW_BASE_URL=https://api.openai.com/v1   # or OpenRouter / DeepSeek / DashScope / Ollama …
export VW_API_KEY=sk-...
export VW_MODEL_VISION=gpt-4o-mini
export VW_MODEL_TEXT=gpt-4o-mini
export VW_VOICE=Tingting                       # macOS say voice
```

Full reference, provider presets and the pluggable-TTS recipes: **[docs/CONFIGURATION.md](docs/CONFIGURATION.md)**.

---

## Privacy — what leaves your machine

| Command | Sends to your configured model endpoint |
|---|---|
| `vw annotate` | every image in the project (base64) |
| `vw footage` | frame sheets covering the whole video, the full OCR subtitle text, peak frames (may contain faces) |
| `vw see` | rendered stills of your content |

`vw screens`, `demo`, `cut`, `talk`, `build`, `snap`, `render` send nothing. There is **no telemetry** in this repository.

- Sensitive material? `vw footage --no-llm` keeps everything local (OCR + shot list only; you then give clip ranges by hand with `src:[a,b]`).
- Call logs (`.vw/llm.jsonl`) record model name, a hash of the input and token usage — never content. `VW_NO_AUDIT=1` turns them off.
- Check the data-processing terms of whichever endpoint you configure. Video-weave cannot make that decision for you.

More: [SECURITY.md](SECURITY.md).

---

## Repository layout

```
SKILL.md              what the agent reads (modes, constraints, workflow)
bin/vw.mjs            CLI: doctor init annotate catalog check build snap see render footage cut transcript talk screens demo
lib/                  compilers, validators, media + render helpers, OCR (Python/Swift)
remotion/             React compositions for the four modes (19 shot components)
references/           the specs the agent reads before writing each script file
assets/music/         library.json (beats, downbeats, energy) — MP3s are fetched, not committed
docs/                 configuration, architecture, roadmap
tests/                node:test suite (validators, JSON parsing, TTS engines, asset manifest)
scripts/              fetch-assets (SHA256), lint (syntax + private-info scan), test runner
```

---

## FAQ

**Does it work without an LLM?** `build` / `cut` / `talk` / `demo` / `snap` / `render` do — you write the script file yourself. `annotate`, `see` and `footage`'s moment-finding are the model-dependent steps.

**Can I use a local model?** Yes, any OpenAI-compatible endpoint works (Ollama, vLLM, LM Studio…). Vision quality drives `annotate`/`see` quality.

**Is Remotion open source?** No. Remotion is free for individuals and companies up to three people; larger companies need a Company License, and automated batch rendering falls under *Remotion for Automators* (per-render pricing). Check <https://www.remotion.dev/pricing> before using it commercially. video-make-master itself is Apache-2.0.

**Why no music files in the repo?** 45 MB of CC BY tracks plus a 17 MB font would make a "skill" repo heavy to clone. `scripts/fetch-assets.mjs` downloads them from the original sources and verifies SHA256 — the beat-sync data in `library.json` only matches those exact files.

**The music is CC BY — do I have to credit it?** Yes, and the compiler does it for you: every film that uses music ends with title / author / licence URL.

**How long does a 90-second explainer take?** Roughly 11–13 beats: a few minutes of TTS + timeline compilation, then one Remotion render (minutes, depending on your machine and `render.concurrency`).

---

## Roadmap

See [docs/ROADMAP.md](docs/ROADMAP.md). Short version: cross-platform OCR, more shot types, a hosted render recipe, and a template gallery.

## Contributing

Issues and PRs are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Good first issues are labelled; the validator suite is the easiest place to start.

## License & credits

video-make-master is **Apache-2.0** ([LICENSE](LICENSE)) — commercial use is allowed. Music, fonts and runtime dependencies (including Remotion's licensing terms) are listed in [NOTICE.md](NOTICE.md).

If video-make-master saved you an afternoon, a ⭐ helps other people find it.
