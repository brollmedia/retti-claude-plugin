#!/usr/bin/env node
// Retti's two checks on top of post-prod's (design.md (b) 3, 2 Dec 2026). The splice test proved them needed: post-prod's
// check() passed a version whose music bed dropped 17 dB under a new line.
//
//   node retti-check.mjs bed  --bed <music track of the NEW version> --from <s> --to <s> [--window 8] [--drop 6] [--rise 6] [--gap 1]
//        The music under the changed stretch holds: its median momentary loudness is no more than 6 dB under the quieter
//        of the 8 s either side, no more than 6 dB over the louder, and never silent for 1 s inside the change.
//        Calibrated 3 Dec 2026 with tools/calibrate-bed.mjs on a 10-minute test bed, 40 edits of 3 and 6 s: the true
//        music passed 40/40 (worst -3.6 dB), its Demucs split 37/40 (the 3 failures are real: the split ate the bed by
//        7-8 dB there), a 17 dB dropout failed 40/40 (closest -7.2 dB) and silence 40/40. The old check (3 dB at 0.5 s
//        edges) passed 2 of 10 windows of the true music. Give the bed you mixed into the new version, on its clock.
//   node retti-check.mjs line --voice <voice track, or the final mix> --from <s> --to <s> [--around 12] [--tolerance 3|4]
//        A replaced or new line sits with the voice around it: its gated loudness is within the range of the 12 s
//        either side, give or take 3 LU (4 LU for a line under 4 s). Calibrated 3 Dec 2026 (tools/calibrate-line.mjs):
//        the untouched voice passed 80 of 80 lines (3 s and 5.2 s, 40 positions each), a matched home take
//        passed (and so did it pushed 3 LU either way), the raw take (-17 LU) and the matched take pushed 6 LU either
//        way failed.
//
// Prints one JSON object: { ok, check, pass, detail, numbers }. Pass { pass, detail } on as that check in task_progress's
// checks (bed / line_loudness). Needs ffmpeg on the PATH (or FFMPEG=<path>).
import { spawnSync } from 'node:child_process';

const [cmd, ...rest] = process.argv.slice(2);
const flag = (k, d = null) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : d; };
const num = (k, d) => { const v = Number(flag(k, d)); if (!Number.isFinite(v)) fail('BAD_ARG', `--${k} must be a number`); return v; };
const out = (o) => process.stdout.write(`${JSON.stringify(o, null, 2)}\n`);
function fail(code, error) { out({ ok: false, code, error }); process.exit(1); }
const FF = process.env.FFMPEG || 'ffmpeg';

/** Gated loudness (BS.1770's -70 LUFS absolute and -10 LU relative gates) of the momentary frames in (lo, hi]. */
function gated(fr, lo, hi) {
  let v = fr.filter(([t]) => t > lo + 0.4 && t <= hi).map(([, m]) => m).filter((m) => m > -70);
  if (!v.length) return null;
  const e = (a) => 10 * Math.log10(a.reduce((x, m) => x + 10 ** (m / 10), 0) / a.length);
  const rel = e(v) - 10; v = v.filter((m) => m > rel);
  return v.length ? e(v) : null;
}
/** ebur128 momentary loudness frames [t (on the file's clock), M] for [from, from+dur). */
function momentary(file, from, dur) {
  const r = spawnSync(FF, ['-hide_banner', '-nostats', '-loglevel', 'verbose', '-ss', String(Math.max(0, from)), '-t', String(Math.max(0.5, dur)), '-i', file, '-vn', '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) fail('NO_FFMPEG', `ffmpeg could not run (${r.error.code || r.error.message}). Install ffmpeg or set FFMPEG.`);
  const out = [];
  for (const m of String(r.stderr || '').matchAll(/t:\s*([\d.]+)\s+TARGET:[^M]*M:\s*(-?[\d.]+|-inf)/g)) out.push([Math.max(0, from) + Number(m[1]), m[2] === '-inf' ? -120 : Number(m[2])]);
  if (!out.length && r.status !== 0) fail('FFMPEG_FAILED', String(r.stderr || '').split('\n').slice(-3).join(' ').slice(0, 300));
  return out;
}
const round = (x) => (x == null ? null : Math.round(x * 10) / 10);

if (cmd === 'bed') {
  // Redesigned 3 Dec 2026 after the paid separation test: the first version (3 dB at 0.5 s edges) failed 8 of 10 windows
  // of the TRUE music, because real music moves more than that second to second. Now: medians of the momentary loudness
  // (ebur128 M, 400 ms, every 0.1 s) over the edit and over --window seconds either side. Fail on a sustained drop of
  // --drop dB (6) below the quieter side, a rise of --rise dB (6) above the louder side (the old voice leaking into a
  // split bed), or a gap: --gap seconds (1) in a row inside the edit more than 20 dB under the quieter side.
  const file = flag('bed'); if (!file) fail('USAGE', '--bed <file> is required');
  const from = num('from'), to = num('to'), W = num('window', 8), dropTol = num('drop', 6), riseTol = num('rise', 6), gapS = num('gap', 1);
  if (!(to > from)) fail('BAD_RANGE', '--from must come before --to');
  const start = Math.max(0, from - W - 1);
  const frames = momentary(file, start, to + W - start);
  const med = (lo, hi) => { const v = frames.filter(([t]) => t > lo + 0.4 && t <= hi).map(([, m]) => m).sort((x, y) => x - y); return v.length ? v[Math.floor(v.length / 2)] : null; };
  const before = from >= 1 ? med(Math.max(0, from - W) - 0.4, from) : null;
  const after = med(to - 0.4, to + W);
  const under = med(from - 0.4, to);
  const sides = [before, after].filter((x) => x != null && x > -60);
  if (under == null) fail('NO_MEASURE', 'ffmpeg gave no loudness for the edit');
  if (!sides.length) {
    out({ ok: true, check: 'bed', pass: true, detail: 'no music playing either side of the change, so there is no bed to keep', numbers: { before_lufs: round(before), under_lufs: round(under), after_lufs: round(after) } });
  } else {
    const lo = Math.min(...sides), hi = Math.max(...sides);
    // The longest run of frames inside the edit more than 20 dB under the quieter side.
    let run = 0, longest = 0;
    for (const [t, m] of frames) { if (t <= from + 0.4 || t > to) continue; if (m < lo - 20) { run += 0.1; longest = Math.max(longest, run); } else run = 0; }
    const drop = under - lo, rise = under - hi;
    const problems = [];
    if (drop <= -dropTol) problems.push(`the bed drops ${round(-drop)} dB under the change`);
    if (longest >= gapS) problems.push(`the bed goes silent for ${round(longest)} s inside the change`);
    if (rise >= riseTol) problems.push(`the bed is ${round(rise)} dB louder under the change (something leaked into it)`);
    const pass = !problems.length;
    out({ ok: true, check: 'bed', pass, detail: pass ? `the bed holds: ${round(drop)} dB against the quieter side, no gap` : `${problems.join('; ')}; it must stay within ${dropTol} dB with no gap`, numbers: { before_lufs: round(before), under_lufs: round(under), after_lufs: round(after), change_db: round(drop), rise_db: round(rise), longest_gap_s: round(longest), window_s: W, drop_db: dropTol, rise_db_limit: riseTol } });
  }
} else if (cmd === 'line') {
  // Redesigned 3 Dec 2026, as the bed check was: ±1 LU against the average of the 15 s around failed 3 of 6 windows of
  // the UNTOUCHED voice (real speech swings ±5 LU over a 3 s line). Now the whole line's gated loudness must sit within
  // the range of the --around seconds (12) either side, give or take --tolerance: 3 LU for a line of 4 s or more, 4 LU
  // for a shorter one (short stretches of real speech vary more). Calibration: tools/calibrate-line.mjs.
  const file = flag('voice'); if (!file) fail('USAGE', '--voice <file> is required');
  const from = num('from'), to = num('to'), around = num('around', 12);
  if (!(to > from)) fail('BAD_RANGE', '--from must come before --to');
  const tol = flag('tolerance') != null ? num('tolerance') : (to - from >= 4 ? 3 : 4);
  const fr = momentary(file, Math.max(0, from - around - 1), to - from + 2 * around + 1);
  const line = gated(fr, from, to);
  const before = from >= 1 ? gated(fr, Math.max(0, from - around), from) : null;
  const after = gated(fr, to, to + around);
  if (line == null) fail('NO_MEASURE', 'the line is too short or too quiet to measure (at least 0.4 s of speech)');
  const sides = [before, after].filter((x) => x != null);
  if (!sides.length) fail('NO_MEASURE', `no voice to compare in the ${around} s either side of the line`);
  const lo = Math.min(...sides), hi = Math.max(...sides);
  const under = line - lo, over = line - hi;
  const pass = under >= -tol && over <= tol;
  const detail = pass ? `the line sits with the voice around it (${round(under)} LU over the quieter side, ${round(over)} LU against the louder)`
    : under < -tol ? `the line is ${round(-under)} LU quieter than the quieter side of the voice around it; it may be at most ${tol} LU quieter`
      : `the line is ${round(over)} LU louder than the louder side of the voice around it; it may be at most ${tol} LU louder`;
  out({ ok: true, check: 'line_loudness', pass, detail, numbers: { line_lufs: round(line), before_lufs: round(before), after_lufs: round(after), vs_quieter_lu: round(under), vs_louder_lu: round(over), tolerance_lu: tol, around_s: around } });
} else {
  fail('USAGE', 'Commands: bed --bed <file> --from <s> --to <s> [--window 8] [--drop 6] [--rise 6] [--gap 1] | line --voice <file> --from <s> --to <s> [--around 12] [--tolerance 3|4]');
}
