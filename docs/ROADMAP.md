# Roadmap

Ordered by how much it unlocks, not by how hard it is. Items marked **help wanted** are good first contributions.

## Now

- **Cross-platform OCR** — `vw footage` / `vw screens` currently need macOS Vision (`swiftc`). Plan: an `ocr.cmd` backend so any tool that prints the same JSON works, plus a Python fallback (`rapidocr-onnxruntime` / `pytesseract`); people/faces boxes may be empty and the shot list degrades to text heuristics. **help wanted**
- **Golden-timeline tests** — one fixture project per mode with a snapshot of `timeline.json`, so compiler changes cannot silently shift timing. **help wanted**
- **`vw clean`** — delete caches and intermediate files for a project. **help wanted**
- **Windows support** — the renderer and Python side should work; needs a real run-through on Windows + a PowerShell installer.

## Next

- **A visual language instead of a fixed shot list** — code guarantees the invariants (type scale, grid, safe areas, easing, dwell time, density, no overlap, audio alignment); the model composes scenes from primitives (text, number, image, shape, link, group, mark, chart) and states how they relate; presets remain optional examples. Same three-stage workflow, far more variety per document.
- **More shots and skins** — data-heavy shots (small multiples, slope charts), a light/paper skin for policy and finance topics, and a per-beat skin override.
- **Template gallery** — a few complete, runnable example projects (`examples/`) per mode, with the source material included, so `vw init` → `render` can be verified end to end in under two minutes.
- **Cost and time estimator** — `vw plan <dir>` prints the number of model calls, the TTS characters and a render-time estimate before anything is spent.

## Later

- **Hosted rendering recipe** — a documented, optional path for rendering on a server (queue + object storage). Note that automated batch rendering falls under Remotion's *Automators* licensing; any hosted offering must account for that.
- **Local model presets** — tested configurations for Ollama / vLLM vision models, with the prompt adjustments they need.
- **Editor hand-off** — export `timeline.json` as an OTIO / FCPXML-style project so a human can finish the film in a real NLE.
- **Subtitle export** — `.srt` / `.vtt` next to `final.mp4`.

## Not planned

- A GUI. The agent is the interface.
- Bundling music or fonts in git (they are fetched and verified instead).
- Any telemetry.
