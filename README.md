# Retti for Claude Code

Three skills, all on your own Claude plan:

- `/retti:write` write a long-form video with your Claude, researching as deep as you like, checked by Retti at every
  stage: the outline (`outline_check`), 1 to 5 openings at once (`hook_check`, it names the strongest) and the script
  (`quality_check`), until each says ready. The checks run on Retti's side and answer with a verdict and fixes, with no
  credits (up to 20 of each a day). With Retti Personal they check your own rules too.
- `/retti:improve` Retti Personal's improvement loop: whether your newest uploads hold more viewers than the ones
  before (`retention_progress`), and the automatic improvement that keeps your rules tuned (on or off per channel,
  after every upload, every N uploads or every N days, or now).
- `/retti:finish` your Edit Review notes, finished on your computer (below).

Your Retti Edit Review notes, finished by your own Claude. Retti sorts every note by who can finish it; the ones in
"Your Claude does it" you send from the review, and this plugin's `/retti:finish` makes them on your computer, checks
each change, and sends the next version back to the same review.

- Your Claude plan pays for the edits. Retti's servers never edit your video.
- Every change passes post-prod's checks (joins, flash-free holds, loudness) plus two of Retti's: the music bed stays
  under a change (no drop of 6 dB or more, no gap), and a new line sits with your voice around it (within 3 LU of the 12 s either side; 4 LU for a short line).

## Install

```
claude plugin marketplace add brollmedia/retti-claude-plugin
claude plugin install retti@retti
```

Then connect: either put your Retti key (Settings, API & MCP on retti.ai, an `rti_live_...` key) in `~/.claude/retti.key`,
or run `/mcp` in Claude Code and sign in to Retti. Point it at another server with `RETTI_MCP_URL` (for example a staging
backend). Then run `/retti:write`, `/retti:improve` or `/retti:finish`.

`/retti:write` needs a paid Retti plan. `/retti:improve` needs Retti Personal. `/retti:finish` needs ffmpeg and Node 20+
on the computer, and auto-edit on your Retti account (part of Retti Personal).

## What is inside

- `skills/write/` the `/retti:write` loop (research, outline and `outline_check`, openings and `hook_check`, draft and
  `quality_check`, fix, check again).
- `skills/improve/` the `/retti:improve` loop (`retention_progress`, then `auto_improve`).
- `skills/finish/` the `/retti:finish` loop and its references (editing, re-records).
- `bin/cut-footage.mjs` and `bin/footage/` post-prod's cut engine and checks, VENDORED: never edit them here. The one
  source of truth is cutroom's `server/` files; `node tools/build-engine.mjs` copies them (CUTROOM_REF, default
  release-1201) and `node tools/build-engine.mjs --check` fails when the copies differ. `bin/footage/SOURCE.json` names
  the commit and blobs.
- `bin/retti-check.mjs` Retti's two extra checks (bed continuity, replaced-line loudness).
- `bin/retti-project.mjs` and `bin/project/` fixes from the creator's project files: audio fixes on stems (`mix`), and
  reading a Premiere/Resolve XML or Final Cut FCPXML, checking the rebuild matches the upload shot by shot, holding shots,
  swapping clips, moving sections, changing title words, rendering a stretch from the clips and writing the creator's
  timeline back with the changes. Tests: `node --test test/project.test.mjs` (makes its own tiny clips, plays no sound).
- `bin/retti-upload.mjs` the resumable multipart uploader for the new version and previews.
- `bin/retti-headers.sh` the MCP connection header from `~/.claude/retti.key`.
