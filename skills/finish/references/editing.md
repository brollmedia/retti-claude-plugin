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

## Zooms, punch-ins and a bigger facecam
- A zoom (`effect`, type `zoom`, `area` [x, y, w, h]) scales the whole picture around the area, up to 4x, and never
  shows past the frame edge. So an area in the middle ends up centred and large; an area in a corner stays in that corner.
- "Make the facecam big", "face fills the screen", "enlarge the webcam": do not zoom the whole frame onto a corner
  webcam. Make a facecam cutaway instead: find the webcam box on a frame (look at it), crop it from the section and fill
  the frame with it, then lay it over the stretch as a full `graphic` with a short fade (0.2 to 0.3 s):

      ffmpeg -i section.mp4 -vf "crop=<w>:<h>:<x>:<y>,scale=<W>:<H>:force_original_aspect_ratio=increase,crop=<W>:<H>" -an cam.mp4

  A round webcam: crop the square inside the circle, so the face fills the frame and no ring or screen shows at its edge.
  The webcam's own pixels are few, so a 3x or 4x fill looks soft: say so on the draft's question.
- "Half-way" or "punch in a little": a zoom of 1.5x to 2x on the area, centred on the face where the frame allows.
- Always check the framing (SKILL.md): a frame at the fullest point, the named thing near the middle, as big as asked.

## Music and voice (stems): `retti-project.mjs mix`
Without stems or Retti's split, a note that changes the music under speech is not yours (it is in the editor bucket).
With them, write a plan and run it; it rebuilds the whole soundtrack from the stems, matches the version's loudness (never a new target) and
lays it under the untouched picture:

    node "${CLAUDE_PLUGIN_ROOT}/bin/retti-project.mjs" mix --plan plan.json --video v1.mp4 --words v1.words.json --out v2.mp4

plan.json: `{ "voice": "stems/voice.wav", "music": "stems/music.wav", "sfx": "stems/sfx.wav", "room_tone": "room.wav", "ops": [...] }`.
The ops and their fields are listed at the top of `bin/project/mix.js`:
- music too loud or too quiet: `music_gain`; music fighting the voice: `duck` (-6 to -10 dB; the stem may already be ducked, so
  listen to the stretch before adding more); music out: `music_cut`.
- song swap: `music_swap` with the creator's own file (never a song they have not uploaded). Start the new song on a bar
  where you can, and fade it over 0.5 to 1 s. Always a DRAFT: send a preview and wait for their OK.
- voice: `voice_cut` (a word, breath or stumble, off camera only: on camera the picture must be cut with the cut engine),
  `voice_gain`, `voice_clean` (light first), `voice_insert` (a new take; re-record jobs follow rerecord.md for the take).
  Room tone is needed for cuts and inserts, so the gap is never dead silence.
- effects: `sfx_mute`, `sfx_move` need real effects stems; Retti's split puts effects inside the music.
Never trim or time-stretch the voice to fit music. Run `retti-check.mjs bed` (and `line` for inserts) on the result.

## Project exports: `retti-project.mjs read / check / edit / render / write`
Premiere / Resolve XML or Final Cut FCPXML plus its clips (the `project` and `media` uploads; unzip the media).
1. `read --xml cut.xml --media media/ --state job.json`: the timeline with clip ids (c1, c2...), tracks, titles, and any
   media not found. Missing media: ask the creator for those files; do not guess.
2. `check --state job.json --video v1.mp4 --out check.json`: the match check. It rebuilds the timeline from the clips and
   compares every shot with the upload. Shots that fail (an effect, grade or template we do not rebuild) are LIFTED from
   the upload when you render. A note whose change needs a failed shot rebuilt is not yours: report it `skipped`, "needs
   your editor: <what the check saw>". Under 70 % matched (`matched_pct`): say so and do only stem and cut-engine notes.
3. `edit --state job.json --op ...`, one per change:
   - hold a shot longer: `--op extend --clip c4 --tail 1.2` (or `--head`); refused when the clip has no handle. Clips on
     other tracks that now end early are listed (`straddle`): usually the music bed, so extend it in the mix.
   - b-roll swap: `--op swap --clip c7 --file new.mov [--in 3.5]`. Picking the clip is a judgement: a DRAFT.
   - reorder: `--op move --from 30 --to 42 --at 12` (times before the move). Rebuild the music across both joins.
   - title words: `--op text --clip c9 --text "..."`.
4. `render --state job.json --from <s> --to <s> --out section.mp4 --check check.json --video v1.mp4 [--fonts fonts/]`: the
   changed stretch from the clips, a few seconds either side; then `cut-footage.mjs splice` it into the version as usual.
   A change that changes the length (extend, move) is spliced over the stretch it replaces, from its start to the end of the
   version, or render the whole timeline when that is shorter to explain.
5. `write --state job.json --out cut-v2.xml`: the creator's own timeline file with only these changes in it (their
   effects, grades and templates kept). Upload it with the version (attach it as the job's project file) and tell the
   creator their editor can open it: Premiere File > Import, Resolve File > Import > Timeline, Final Cut File > Import > XML.
Titles: a changed title is drawn as plain text in the creator's font (from `--fonts`), not as their template's animation,
so it is a DRAFT unless the title was plain text; the XML written in step 5 carries the real change for their editor.
Graphics made in After Effects or a Premiere template (MOGRT) cannot be rebuilt here: `skipped`, needs your editor, unless
the job has a code project (Remotion, HyperFrames), which you change at the source and render.

## Sizes and time
Work on stretches, not whole files, whenever you can. Tell the creator before anything that takes more than a few
minutes ("rendering the 20-minute version, about 6 minutes"), and report progress with `pct` while it runs.
