## What this PR changes

<!-- One or two sentences. Which mode(s) does it affect? -->

## Why

<!-- Link the issue, or describe the video you could not make. -->

## How it was verified

- [ ] `npm test`
- [ ] `npm run lint`
- [ ] Ran a real project through `check → build/talk/cut/demo → snap → render` (say which mode)
- [ ] Visual change: attached `contact.jpg` or a frame

## Checklist

- [ ] No timestamps or pixel coordinates were added to a script format
- [ ] New validation rules have tests, and existing rules were not weakened to make a case pass
- [ ] `SKILL.md` / `references/*.md` updated if agent-visible behaviour changed
- [ ] `CHANGELOG.md` updated for user-visible changes
- [ ] No new runtime dependency (or it was discussed in an issue first)
- [ ] No private paths, internal endpoints, keys or client material in the diff (`npm run lint` checks this)
