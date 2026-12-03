// Audio fixes on stems (phase 1): a new soundtrack built from the voice, music and effects stems, the way a mix engineer
// would make the change, then laid back under the untouched picture. Pure: a plan in, ffmpeg inputs and a filter graph
// out (bin/retti-project.mjs runs it). Times are seconds on the version's clock; every stem must start at the version's 0.
//
// plan = { duration, voice, music, sfx?, room_tone?, speech?: [[s,e]...] (from the word clock), ops: [...] }
// ops (each limited to its from..to; ramps are inside the span unless said):
//   music_gain   { from, to, db, ramp=0.4 }                       music up or down for a stretch
//   duck         { from=0, to=end, db=-8, attack=0.3, release=0.45 } extra dip of the music under speech (speech spans from
//                                                                  plan.speech: merged words; the stem may already be ducked)
//   music_swap   { from, to, file, file_in=0, db=0, fade=1 }       old cue faded out over `fade` s at each end, new song in
//   music_cut    { from, to, fade=0.5 }                            music out for a stretch
//   voice_cut    { from, to, ramp=0.015 }                          voice silenced, room tone laid under (off-camera words)
//   voice_gain   { from, to, db, ramp=0.05 }
//   voice_clean  { from=0, to=end, strength='light'|'medium' }     high-pass, de-noise, de-ess; crossfaded in at the edges
//   voice_insert { at, file, to?, db=0, file_in=0 }                a new take from `at` (replacing the voice up to `to`, or
//                                                                  the take's length given as `len`), room tone under it
//   sfx_mute     { from, to, ramp=0.01 }
//   sfx_move     { from, to, by }                                  the effects in from..to played `by` seconds later
// The graph ends with a true-peak-safe limiter (-1 dBTP) and is trimmed to `duration` exactly.

export const OPS = ['music_gain', 'duck', 'music_swap', 'music_cut', 'voice_cut', 'voice_gain', 'voice_clean', 'voice_insert', 'sfx_mute', 'sfx_move'];
const n = (x) => Number(Number(x).toFixed(4));
const g = (db) => n(10 ** (Number(db) / 20));

/** weight 0..1 inside from..to, ramping over r at each edge (inside the span). */
export const win = (from, to, r) => `clip((t-${n(from)})/${n(Math.max(r, 0.001))}\,0\,1)*clip((${n(to)}-t)/${n(Math.max(r, 0.001))}\,0\,1)`;
/** a volume filter that scales by `gain` inside the span and 1 outside. */
export const spanVol = (from, to, gain, r) => `volume='1+(${n(gain)}-1)*${win(from, to, r)}':eval=frame`;

/** Words ([s,e,w] or {start,end}) → speech spans, merging gaps shorter than `gap`. */
export function speechSpans(words, gap = 0.5) {
  const list = (Array.isArray(words) ? words : words?.words || [])
    .map((w) => (Array.isArray(w) ? [Number(w[0]), Number(w[1])] : [Number(w.start ?? w.s), Number(w.end ?? w.e)]))
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s)
    .sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [s, e] of list) {
    const last = out[out.length - 1];
    if (last && s - last[1] < gap) last[1] = Math.max(last[1], e); else out.push([s, e]);
  }
  return out;
}

export function validate(plan) {
  const errs = [];
  if (!(plan?.duration > 0)) errs.push('duration (seconds) is needed');
  if (!plan?.voice) errs.push('voice stem is needed');
  if (!plan?.music) errs.push('music stem is needed');
  const end = plan?.duration || 0;
  for (const [i, o] of (plan?.ops || []).entries()) {
    const at = `ops[${i}] ${o?.op}`;
    if (!OPS.includes(o?.op)) { errs.push(`${at}: unknown op`); continue; }
    const from = o.from ?? o.at ?? 0, to = o.to ?? end;
    if (!(from >= 0) || !(to <= end + 0.01) || (o.op !== 'voice_insert' && !(to > from))) errs.push(`${at}: from/to must sit inside 0..${end} with from < to`);
    if (['music_swap', 'voice_insert'].includes(o.op) && !o.file) errs.push(`${at}: file is needed`);
    if (o.op === 'voice_insert' && !(o.to > o.at) && !(o.len > 0)) errs.push(`${at}: give to (the end of the line it replaces) or len (the take's length)`);
    if (['voice_cut', 'voice_insert'].includes(o.op) && !plan.room_tone) errs.push(`${at}: room tone is needed so the gap is not dead silence`);
    if (['sfx_mute', 'sfx_move'].includes(o.op) && !plan.sfx) errs.push(`${at}: an effects stem is needed (Retti's split keeps effects inside the music)`);
    if (o.op === 'duck' && !(plan.speech?.length)) errs.push(`${at}: speech spans are needed (pass the word clock)`);
    if (o.op === 'sfx_move' && !Number.isFinite(o.by)) errs.push(`${at}: by (seconds) is needed`);
  }
  return errs;
}

/**
 * → { inputs: [{ path, loop? }], graph, out: '[mix]' }. The caller runs:
 *   ffmpeg -i voice -i music [-i sfx] [-stream_loop -1 -i room] [-i each op file] -filter_complex <graph> -map [mix] ...
 */
export function buildMix(plan) {
  const errs = validate(plan);
  if (errs.length) { const e = new Error(errs.join('; ')); e.code = 'BAD_PLAN'; throw e; }
  const D = n(plan.duration);
  const inputs = [{ path: plan.voice }, { path: plan.music }];
  const idx = { voice: 0, music: 1 };
  if (plan.sfx) { idx.sfx = inputs.length; inputs.push({ path: plan.sfx }); }
  const L = [];
  const norm = (i, label) => L.push(`[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=0:${D},asetpts=PTS-STARTPTS[${label}]`);
  norm(idx.voice, 'v0'); norm(idx.music, 'm0');
  if (plan.sfx) norm(idx.sfx, 'x0');
  const st = { v: 0, m: 0, x: 0 };
  const cur = (k) => `${k}${st[k]}`;
  const chain = (k, filter) => { L.push(`[${cur(k)}]${filter}[${k}${st[k] + 1}]`); st[k]++; };
  const extra = []; // laid onto a track after its own filters: { k, label }
  const roomUses = [];
  const ops = plan.ops || [];
  for (const o of ops) {
    const from = n(o.from ?? 0), to = n(o.to ?? D);
    switch (o.op) {
      case 'music_gain': chain('m', spanVol(from, to, g(o.db), o.ramp ?? 0.4)); break;
      case 'music_cut': chain('m', spanVol(from, to, 0, o.fade ?? 0.5)); break;
      case 'duck': {
        const a = Math.max(o.attack ?? 0.3, 0.01), r = Math.max(o.release ?? 0.45, 0.01);
        const spans = speechSpans((plan.speech || []).map(([s, e]) => [s, e]), a + r)
          .map(([s, e]) => [Math.max(s, from), Math.min(e, to)]).filter(([s, e]) => e > s);
        if (!spans.length) break;
        const sum = spans.map(([s, e]) => `clip((t-${n(s - a)})/${n(a)}\,0\,1)*clip((${n(e + r)}-t)/${n(r)}\,0\,1)`).join('+');
        chain('m', `volume='1+(${g(o.db ?? -8)}-1)*clip(${sum}\,0\,1)':eval=frame`);
        break;
      }
      case 'music_swap': {
        const f = Math.max(o.fade ?? 1, 0.05);
        chain('m', spanVol(from - f, to + f, 0, f));
        const i = inputs.length; inputs.push({ path: o.file });
        const len = n(to - from + 2 * f);
        const lab = `sw${i}`;
        L.push(`[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=${n(o.file_in ?? 0)}:${n((o.file_in ?? 0) + len)},asetpts=PTS-STARTPTS,afade=t=in:d=${n(f)},afade=t=out:st=${n(len - f)}:d=${n(f)},volume=${g(o.db ?? 0)},adelay=${Math.round(Math.max(from - f, 0) * 1000)}:all=1,apad,atrim=0:${D}[${lab}]`);
        extra.push({ k: 'm', label: lab });
        break;
      }
      case 'voice_cut': chain('v', spanVol(from, to, 0, o.ramp ?? 0.015)); roomUses.push([from, to]); break;
      case 'voice_gain': chain('v', spanVol(from, to, g(o.db), o.ramp ?? 0.05)); break;
      case 'voice_clean': {
        const nr = o.strength === 'medium' ? 18 : 10;
        const a = `vc${st.v}a`, b = `vc${st.v}b`, c = `vc${st.v}c`;
        L.push(`[${cur('v')}]asplit=2[${a}][${b}]`);
        L.push(`[${b}]highpass=f=80,afftdn=nr=${nr}:nf=-40,deesser=i=0.3[${c}]`);
        const w = win(from, to, 0.05);
        L.push(`[${a}]volume='1-${w}':eval=frame[${a}w]`);
        L.push(`[${c}]volume='${w}':eval=frame[${c}w]`);
        L.push(`[${a}w][${c}w]amix=inputs=2:normalize=0:duration=first[v${st.v + 1}]`); st.v++;
        break;
      }
      case 'voice_insert': {
        const at = n(o.at), end = n(o.to ?? at + o.len);
        chain('v', spanVol(at, end, 0, 0.015));
        roomUses.push([at, end]);
        const i = inputs.length; inputs.push({ path: o.file });
        const lab = `tk${i}`;
        const tin = n(o.file_in ?? 0);
        L.push(`[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=${tin}:${n(tin + (end - at))},asetpts=PTS-STARTPTS,afade=t=in:d=0.01,afade=t=out:st=${n(Math.max(end - at - 0.02, 0))}:d=0.02,volume=${g(o.db ?? 0)},adelay=${Math.round(at * 1000)}:all=1,apad,atrim=0:${D}[${lab}]`);
        extra.push({ k: 'v', label: lab });
        break;
      }
      case 'sfx_mute': chain('x', spanVol(from, to, 0, o.ramp ?? 0.01)); break;
      case 'sfx_move': {
        const a = `mv${st.x}a`, b = `mv${st.x}b`;
        L.push(`[${cur('x')}]asplit=2[${a}][${b}]`);
        L.push(`[${a}]${spanVol(from, to, 0, 0.01)}[x${st.x + 1}]`); st.x++;
        L.push(`[${b}]atrim=${from}:${to},asetpts=PTS-STARTPTS,adelay=${Math.round(Math.max(from + o.by, 0) * 1000)}:all=1,apad,atrim=0:${D}[${b}d]`);
        extra.push({ k: 'x', label: `${b}d` });
        break;
      }
      default: break;
    }
  }
  if (roomUses.length) {
    const i = inputs.length; inputs.push({ path: plan.room_tone, loop: true });
    const w = roomUses.map(([s, e]) => win(s, e, 0.03)).join('+');
    L.push(`[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:${D},asetpts=PTS-STARTPTS,volume='clip(${w}\,0\,1)':eval=frame[room]`);
    extra.push({ k: 'v', label: 'room' });
  }
  const tracks = ['v', 'm', ...(plan.sfx ? ['x'] : [])].map((k) => {
    const more = extra.filter((e) => e.k === k).map((e) => `[${e.label}]`);
    if (!more.length) return `[${cur(k)}]`;
    L.push(`[${cur(k)}]${more.join('')}amix=inputs=${more.length + 1}:normalize=0:duration=first[${k}f]`);
    return `[${k}f]`;
  });
  L.push(`${tracks.join('')}amix=inputs=${tracks.length}:normalize=0:duration=first,alimiter=limit=0.891:level=false,atrim=0:${D}[mix]`);
  return { inputs, graph: L.join(';\n'), out: '[mix]' };
}

/** ffmpeg arguments for a plan (graph passed as a file, so long duck curves never hit the command-line limit). */
export function mixArgs(built, graphFile, outWav, { scriptFlag = '-/filter_complex' } = {}) {
  const args = ['-hide_banner', '-y'];
  for (const i of built.inputs) { if (i.loop) args.push('-stream_loop', '-1'); args.push('-i', i.path); }
  args.push(scriptFlag, graphFile, '-map', built.out, '-c:a', 'pcm_s24le', '-ar', '48000', outWav);
  return args;
}
