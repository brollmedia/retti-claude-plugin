# A re-record job ("Put it in my video")

The brief's `take` has the creator's recorded take, the line they read, and the gap it goes into (from, to on the version's
clock). Retti wrote the line (Script Writer) and measured the take; the creator picked it. Your job is to land it so
nobody can hear the join.

1. Download the take, the version, and the voice/music stems (or Retti's split). Without either, and with music playing
   under the gap, the bed would drop under the new line (measured: about 17 dB): report the note `skipped` with "add your
   stems or split the voice and music in Retti first", unless no music plays in the gap. With Retti's split (no real
   stems) the result is a draft: preview it and `ask_person` ("Made from a split of your finished video, so listen once.")
   before it goes in the version.
2. Room tone: if a `room_tone` upload exists, denoise the take with it (`afftdn` with a noise profile from the room tone).
3. Loudness: match the take to the 15 s of the creator's voice around the gap (ebur128 on the voice stem, both sides),
   then EQ-match in 2 passes against the voice's band shape (compare 1/3-octave levels, correct with `equalizer` bands).
4. Fit: the take must fit the gap. Pad or tighten only the pause after it; never time-stretch the voice. A take longer
   than the gap by more than 0.25 s is refused by Retti already; do not force it.
5. Build the stretch: voice (old voice with the gap replaced by the take) + the continuous music bed + effects, at the
   version's levels. Render the picture for the stretch unchanged (a voice-only line plays over the existing picture).
6. Splice it in, then run every check, including **bed** and **line_loudness**:
   - `retti-check.mjs bed --bed <music you mixed> --from <gap from> --to <gap to>`
   - `retti-check.mjs line --voice <new voice track> --from <gap from> --to <gap to>`
7. Report the note done with the checks, upload the version, complete the job. In the summary say how far the line's
   loudness and the bed moved (the checks' numbers).

On-camera lines (a camera take) are not covered yet: land the take's sound over the existing picture if that reads well,
otherwise report it skipped ("an on-camera re-shoot needs your editor for now").
