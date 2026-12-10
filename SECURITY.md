# Security Policy

## Supported versions

| Version | Supported |
|---|---|
| 1.0.x | ✅ |

## Reporting a vulnerability

Please **do not** open a public issue for security problems. Open a [private security advisory](https://github.com/Swingland-coder/video-make-master/security/advisories/new) instead, or email the maintainer (address in the repository profile).

Include: what you found, how to reproduce it, affected version, and whether it needs local access. You can expect an acknowledgement within 7 days and a fix or mitigation plan within 30 days.

## What this project does with your data

video-make-master runs on your machine. It has **no telemetry, no analytics, no crash reporting**.

Network traffic comes from exactly four places:

1. **Your model endpoint** (`llm.baseURL`). These commands send content there:
   | Command | Content sent |
   |---|---|
   | `vw annotate` | every image in the project (base64) |
   | `vw footage` | frame sheets covering the whole video, the full OCR subtitle text, peak frames (may contain faces) |
   | `vw see` | rendered stills of your content |
   `screens`, `demo`, `cut`, `talk`, `build`, `snap`, `render` send nothing. Use `vw footage --no-llm` to keep footage analysis fully local.
2. **`npm install`** when you install dependencies.
3. **`scripts/fetch-assets.mjs`** — downloads music and font from incompetech.com and GitHub, verified by SHA256.
4. **Remotion** — downloads Chrome Headless Shell on first render.

API keys are read from environment variables (or an optional credentials file), never written to disk by video-make-master, and never logged.

## Hardening already in place

- All child processes are spawned with argument arrays — no shell interpolation.
- The local asset server used during rendering binds to `127.0.0.1` on a random port, serves only regular files inside the project directory (symlinks that escape it are refused), answers CORS only to localhost origins, and validates `Range` headers.
- LLM output is parsed as data only; it is never evaluated or executed.
- `npm run lint` scans the repository for personal absolute paths, internal domains, API-key-shaped strings and private-key blocks.

## Known limitations

- **Prompt injection**: document text and subtitles are placed into model prompts. A hostile document can make the model return malformed JSON; there is no code-execution path, but review generated scripts before rendering.
- **Render-time fetches**: `timeline.json` / `assets.json` may contain absolute `http(s)` image URLs, and the headless browser will fetch them. Only render projects you trust.
- **Disk usage**: source media is copied into the project directory and intermediate files are kept. Delete the project directory when you are done.
- **Third-party licences**: Remotion is not OSI open source and has company-licensing terms; music is CC BY 4.0 and requires attribution. See [NOTICE.md](NOTICE.md).
