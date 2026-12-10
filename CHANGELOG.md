# Changelog

All notable changes to this project are documented here. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] — first public release

### Added

- Four production pipelines, all driven by one editable script file each:
  - **Explainer** — document → narrated explainer video (19 shot types, two skins).
  - **Cut** — raw footage → highlight reel with beat-synced piano.
  - **Commentary** — talk/keynote → narrated commentary with verbatim quotes and graphics.
  - **Demo** — screen recordings → product video (5 narrative skeletons, 8 camera moves, 9:16 default).
- `vw doctor` — environment and configuration self-check.
- `vw footage --no-llm` — fully local footage analysis; nothing is sent to a model.
- Pluggable TTS: `tts.engine: say | command` (edge-tts, piper, OpenAI TTS, …).
- `config.local.json` + environment-variable overrides (`VW_BASE_URL`, `VW_API_KEY`, `VW_MODEL_*`, `VW_VOICE`, `VW_TTS_ENGINE`, `VW_BROWSER_EXECUTABLE`, `VW_CONCURRENCY`, `VW_NO_AUDIT`).
- `scripts/fetch-assets.mjs` — music and font downloaded on demand, SHA256-verified (repository shrank from 62 MB to ~0.5 MB).
- `npm test` (node:test) and `npm run lint` (syntax, JSON, Python, private-information scan).
- CI workflow, issue/PR templates, Dependabot, `docs/CONFIGURATION.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `SECURITY.md`.

### Changed

- Configuration no longer contains any endpoint, model name, credential path or absolute path; defaults point at a public OpenAI-compatible endpoint and can be overridden per layer.
- `install.sh` targets any agent skills directory (`~/.agents/skills`, `~/.claude/skills`, `~/.codex/skills`, or a path you pass), checks PDF dependencies, and exits non-zero when a hard requirement is missing.
- Music attribution now always appears on the end card in Cut, Commentary and Demo modes, in the format required by CC BY 4.0 (title, author, licence URL). Cut mode adds a credit-only end card when music is used but no `end` was written.
- The local asset server used during rendering now serves only regular files inside the project directory, refuses symlinks that escape it, answers CORS to localhost origins only, and validates `Range` headers.
- Contact-sheet labels fall back to the bundled Noto Sans SC (or a system CJK font) instead of a macOS-only path; when no font is found, labels are skipped instead of failing the command.
- Remotion bundle cache keys include dependency versions and `lib/shots.json`, so upgrades do not reuse a stale bundle.
- Call logs record model name, input hash and token usage only; the “training data” wording was removed and `VW_NO_AUDIT=1` disables them entirely.

### Fixed

- `checkCut` now rejects `speed` outside 0.25–8 and non-positive `freeze.len` (previously `speed: 0` produced a NaN timeline).
- TTS output and the converted WAV can no longer collide when `tts.ext` is `wav`.
- Narration that starts with `-` is passed to macOS `say` through a file, so it is not mistaken for an option.

### Security

- CORS wildcard removed from the local asset server.
- Symlink escape and malformed-URI crashes fixed in the same server.

### Known limitations

- Burned-in-subtitle OCR (`vw footage`, `vw screens`) requires macOS Vision.
- Windows is untested.

[1.0.0]: https://github.com/Swingland-coder/video-make-master/releases/tag/v1.0.0
