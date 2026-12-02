# Editing a Retti job on this computer

Read once per session, before the first edit.

## ffmpeg
Run `ffmpeg -version`. Not found: look only in `$LOCALAPPDATA/Microsoft/WinGet/Links/ffmpeg.exe` (Windows, after a winget
install), `where ffmpeg` / `command -v ffmpeg`, `/opt/homebrew/bin`, `/usr/local/bin`, `C:/ffmpeg/bin`. Never search the
disk. Not there: `ask_person` to install it (on Windows: `winget install Gyan.FFmpeg`), and wait.

## The word clock
`get_words` on the job's version. Each word is `[start, end, word]` on the version's clock. Give the file as the source's
`words` in the engine's edit list. A cut that would split a sentence is refused by `cut-footage.mjs plan`: move the edge to
the gap the plan suggests, never `--force` past a MID_SENTENCE problem.

## Changing one stretch
1. `get_section` with a few seconds either side of the change (the engine needs room for its seams). Time 0 of the
   section is `from` on the version's clock.
2. Make the change on the section with the engine (`plan`, then `render`; `effect` for zooms, titles, captions, blurs).
   Seams: the engine picks J, L, crossfade, dissolve or dip; keep its choice unless the note asks otherwise.
3. Splice it back: `node "${CLAUDE_PLUGIN_ROOT}/bin/cut-footage.mjs" splice --base v1.mp4 --from <s> --to <s> --section <changed> --out v2.mp4`.
   It re-encodes only the frames around the change; if its check fails it falls back to a full render (slower, same result).
   Several notes: splice them one after another into the same output, later stretches first so earlier times do not move.
4. Run the checks in SKILL.md on the spliced file.

## Music and voice
Without stems or Retti's split, a note that changes the music under speech is not yours (it is in the editor bucket).
With them: rebuild the changed stretch from voice + music (+ effects) at the same levels as the version around it, then
splice. Duck by 6 to 10 dB under speech, ride back over 0.3 to 0.5 s. Never trim or time-stretch the voice to fit music.

## Project exports
Premiere / Resolve XML or Final Cut FCPXML plus its media: read the timeline to find the clip under the note, use its
handles to hold a shot longer, rebuild an overlay from its layer, or relink. Render only the changed stretch at the
version's frame rate, size and codec settings (ffprobe the version), then splice.

## Sizes and time
Work on stretches, not whole files, whenever you can. Tell the creator before anything that takes more than a few
minutes ("rendering the 20-minute version, about 6 minutes"), and report progress with `pct` while it runs.
