# Architecture

## The invariant

> The script file is the only thing a human or an agent edits. Timing is measured, geometry is computed, taste is enforced by code.

Everything else follows from that sentence:

- A beat says **what** to say (`say`), **what the audience should get** (`intent`), and **which shot** expresses it (`shot` + `args`).
- No beat contains a timecode. `vw build` synthesises the narration, measures it, and writes `timeline.json`.
- No shot component contains layout numbers from the script. Positions, font sizes and easing live in `remotion/kit.tsx` and the shot components.

## Layers

```
SKILL.md + references/*.md     what the agent reads (rules, field specs, shot catalogue)
        │
bin/vw.mjs                     CLI: parses args, orchestrates, prints ✗ / △
        │
lib/*.mjs                      validators → compilers → timeline.json
lib/*.py, lib/ocr.swift        measurements: PDF extraction, motion analysis, OCR
        │
remotion/*.tsx                 pure rendering: reads timeline.json, draws frames
```

`timeline.json` is the contract between the compilers and Remotion. The React side never reads a script file.

## Per-mode pipeline

| Stage | Explainer | Cut | Commentary | Demo |
|---|---|---|---|---|
| Measure | `init` (text, images) + `annotate` (vision) | `footage` (crop, OCR, moments) | `footage` + `transcript` | `screens` (events, still spans, screen text) |
| Script | `script.json` | `cut.json` | `talk.json` | `demo.json` |
| Validate | `checkScript` | `checkCut` | `checkTalk` | `checkDemo` + `checkFormat` + `checkCoverage` |
| Compile | `compile` (TTS clock) | `compileCut` (clip clock + beat snapping) | `compileTalk` (narration clock) | `compileDemo` (shot clock) |
| Review | `snap` + `see` | `snap` | `snap` + `see` | `snap` |
| Render | `render` → `out/final.mp4` | same | same | same |

Each validator returns `{ errors, warnings }`. Errors are hard stops (`exit 2`); warnings are judgement calls the agent must consider.

## What the validators actually enforce

- **Type and shape** — argument types from `lib/shots.json` (`text:N`, `num:N`, `pct`, `image`, `region:image`, `sub:K`, `idx:K`, `pair`, `list:T:a-b`), visual width limits, required fields.
- **Traceability** — `anchor` and `marks` must occur in the narration, in order; `sourceRefs` must be verbatim in the source text; numbers in narration must appear in the source; in Commentary mode every number and quote must appear in the transcript or on screen.
- **Assets** — image ids exist, regions exist in the annotation, zoom never exceeds 1.5× the recording's pixels, every screen in the inventory is either used or explicitly skipped with a reason.
- **Rhythm** — no shot three times in a row, no shot more than a third of the film, ≤2 whip/flash transitions, ≤2 `statement` shots, dead-frame share ≤15% in Demo mode.
- **Taste** — no page numbers or ordinals on screen (`01/05`, `第3章`, `PART 2`, `①`), screen text may not be a copy of the narration.

## Clocks

| Mode | What the clock is |
|---|---|
| Explainer | real narration duration per beat; anchors and marks are found inside the audio length |
| Cut | natural clip length, with cut points snapped to the music's downbeats (`library.json`) |
| Commentary | narration duration, with a minimum per beat for the graphic to land |
| Demo | shot length; narration longer than the shot is an error, not a stretch |

## Caching

| Artefact | Key |
|---|---|
| TTS wav | engine + voice + rate + text |
| Rendered clip / still | source path + time range + crop/overlay parameters + `VERSION` |
| Remotion bundle | digest of all `remotion/**/*.{ts,tsx}` + `package.json` + `lib/shots.json` |
| Normalised music | track id, under `<skill>/.cache/` |

Caches live inside the project directory (except the bundle, music and OCR binary, which live in `<skill>/.cache/`). Delete the project directory to reclaim disk.

## Rendering

`lib/render.mjs` bundles `remotion/` with `@remotion/bundler`, starts a local HTTP server that exposes **only** the project directory to the headless browser (127.0.0.1, random port, localhost-only CORS, symlink-escape refused), and calls `renderMedia` / `renderStill`. Compositions: `Film` (explainer), `Cut`, `Talk`, `Demo`, wrapped by `Reframe` for non-16:9 canvases.

## Where the design is heading

The current shot catalogue is a fixed set of layouts. The planned direction (see [ROADMAP.md](ROADMAP.md)) is a small visual language — code guarantees the invariants (type scale, grid, safe areas, easing, dwell time, density, no overlap, audio alignment), the model composes scenes from primitives, and presets stay optional examples.
