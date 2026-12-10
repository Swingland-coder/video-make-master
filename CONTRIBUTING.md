# Contributing

Thanks for wanting to help. video-make-master is small on purpose: one CLI, a few compilers, a set of React shots.

## Before you start

```bash
git clone https://github.com/Swingland-coder/video-make-master.git
cd video-make-master
npm install
npm run fetch-assets     # music + font (SHA256 verified)
npm test                 # node:test suite
npm run lint             # syntax, JSON, Python, private-info scan
node bin/vw.mjs doctor
```

Node ≥ 18.18. The test suite needs `ffmpeg` for the TTS-engine tests; everything else is pure JavaScript.

## Where to start

| I want to… | Look at |
|---|---|
| add a shot to explainer mode | `lib/shots.json` (args + intents) → `remotion/shots/*.tsx` → `references/script.md` |
| tighten a validator | `lib/schema.mjs`, `lib/cut.mjs`, `lib/talk.mjs`, `lib/demo.mjs` — **add a test for every new rule** |
| support a new TTS engine or OCR backend | `lib/media.mjs`, `lib/footage.mjs` |
| fix a platform issue | `lib/render.mjs`, `lib/media.mjs`, `install.sh` |
| improve docs | `README*.md`, `docs/`, `references/` |

Issues labelled `good first issue` are deliberately small.

## Rules of the road

1. **The script file is the only editable source.** No timestamps, no pixel coordinates in user-facing formats. Timing comes from measured narration; geometry comes from the layout code.
2. **Validation is a feature.** If a rule can be checked, check it and report `✗` with a message that says what to do. Warnings (`△`) are for judgement calls.
3. **Do not weaken an existing check to make a case pass.** Add a narrow, documented exception instead.
4. **Keep the agent's manual honest.** `SKILL.md` and `references/*.md` are read by the model at runtime — if behaviour changes, update them in the same PR.
5. **No new runtime dependencies without discussion.** The dependency list is deliberately tiny (Remotion + React).

## Pull requests

- One topic per PR; a small PR gets reviewed quickly.
- Run `npm test` and `npm run lint` before pushing.
- Describe *what changed and why*, and say which mode(s) you exercised. A `contact.jpg` from `vw snap` is the best possible evidence for visual changes.
- Breaking changes to `script.json` / `cut.json` / `talk.json` / `demo.json` need a note in `CHANGELOG.md` and a migration line in the PR.

## Adding a shot (checklist)

1. `lib/shots.json`: `intents`, `energy`, `camera`, `desc`, `args` (types: `text:N`, `num:N`, `pct`, `image`, `region:image`, `sub:K`, `idx:K`, `pair`, `list:T:a-b`; `!` = required).
2. `remotion/shots/*.tsx`: implement the component, register it in `remotion/Film.tsx`.
3. `references/script.md`: add a line to “怎样选镜头”.
4. `tests/schema.test.mjs`: a fixture that passes and one that fails.
5. Run a real project through `check → build → snap` and look at the contact sheet.

## Commit messages

Conventional Commits, in English or Chinese:

```
feat(shots): add quote-pull highlight sweep
fix(cut): reject speed outside 0.25–8 (was producing NaN timelines)
docs(readme): clarify macOS OCR requirement
```

## Code of conduct

Participation is governed by [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
