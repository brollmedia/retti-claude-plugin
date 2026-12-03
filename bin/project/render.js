// Rebuild a stretch of the timeline from the source clips (phases 2 and 3). Pure: model + options in, ffmpeg inputs and a
// filter graph out. Used two ways:
//   - the match check renders the whole timeline small and compares it with the creator's upload (check.js);
//   - a fix renders only the changed stretch at full size, and cut-footage.mjs splice lays it into the version.
// What it draws: every enabled video clip, bottom track first, fitted inside the frame and centred (the editors' default
// for footage of another size); stills held; titles as plain text in the creator's font when we have it. What it cannot:
// the effects listed in each clip's fx. Shots the match check failed are LIFTED: taken from the creator's own upload at
// the same moment, so a fix never redraws what we cannot rebuild.
import { allClips } from './timeline.js';

const n = (x) => Number(Number(x).toFixed(4));
const STILL = /\.(png|jpe?g|tiff?|bmp|webp|psd)$/i;
const escText = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\u2019").replace(/:/g, '\\:').replace(/%/g, '\\%').replace(/\n/g, ' ');
const escPath = (p) => String(p).replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");

/**
 * opts: { from=0, to=duration, width, height, fps, lift: { video, ids: [clip ids] }, audio: 'timeline' | 'none',
 *         fonts: { 'Font Name': path }, font: fallback font file }
 * → { inputs: [[...ffmpeg input args]], graph, video: '[vout]', audio: '[aout]' | null, len, lifted: [ids], drawn: [ids] }
 */
export function buildRender(model, opts = {}) {
  const from = n(opts.from ?? 0), to = n(opts.to ?? model.duration), len = n(to - from);
  if (!(len > 0)) { const e = new Error('Nothing to render: to must be after from.'); e.code = 'BAD_RANGE'; throw e; }
  const W = opts.width || model.width, H = opts.height || model.height, fps = opts.fps || model.fps;
  const liftIds = new Set(opts.lift?.ids || []);
  const inputs = [], L = [], lifted = [], drawn = [];
  L.push(`color=c=black:s=${W}x${H}:r=${n(fps)}:d=${len},format=yuv420p[base0]`);
  let base = 'base0', k = 0;
  const live = (c) => c.enabled && c.start < to - 1e-6 && c.start + c.dur > from + 1e-6;
  const vtracks = model.tracks.filter((t) => t.kind === 'video');
  for (const t of vtracks) {
    for (const c of t.clips.filter(live)) {
      const s = Math.max(c.start, from), e = Math.min(c.start + c.dur, to);
      const at = n(s - from), d = n(e - s);
      const lift = liftIds.has(c.id) && opts.lift?.video;
      if (c.type === 'title' && !lift) {
        const font = opts.fonts?.[c.font] || opts.font;
        const size = Math.round((c.fontSize ? (c.fontSize / 1080) * H : H * 0.06));
        L.push(`[${base}]drawtext=${font ? `fontfile='${escPath(font)}':` : ''}text='${escText(c.text)}':fontsize=${size}:fontcolor=white:borderw=${Math.max(1, Math.round(size / 18))}:bordercolor=black@0.6:x=(w-text_w)/2:y=h*0.78-text_h/2:enable='between(t,${at},${n(at + d)})'[base${++k}]`);
        base = `base${k}`; drawn.push(c.id);
        continue;
      }
      if (c.type !== 'media' && !lift) continue;
      const i = inputs.length;
      if (lift) {
        inputs.push(['-ss', `${n(s)}`, '-t', `${d}`, '-i', opts.lift.video]);
        lifted.push(c.id);
      } else if (STILL.test(c.file)) {
        inputs.push(['-loop', '1', '-framerate', `${n(fps)}`, '-t', `${d}`, '-i', c.file]);
      } else {
        const srcIn = c.in + (s - c.start) * c.speed;
        inputs.push(['-ss', `${n(Math.max(srcIn, 0))}`, '-t', `${n(d * c.speed + 0.05)}`, '-i', c.file]);
      }
      const sp = lift ? 1 : c.speed;
      L.push(`[${i}:v]setpts=(PTS-STARTPTS)/${n(sp)},fps=${n(fps)},scale=${W}:${H}:force_original_aspect_ratio=decrease,format=yuva420p,trim=duration=${d},setpts=PTS-STARTPTS+${at}/TB[c${i}]`);
      L.push(`[${base}][c${i}]overlay=x=(W-w)/2:y=(H-h)/2:eof_action=pass:enable='between(t,${at},${n(at + d)})'[base${++k}]`);
      base = `base${k}`;
    }
  }
  L.push(`[${base}]trim=duration=${len},setpts=PTS-STARTPTS,format=yuv420p[vout]`);

  let audio = null;
  if (opts.audio !== 'none') {
    const parts = [];
    for (const t of model.tracks.filter((x) => x.kind === 'audio')) {
      for (const c of t.clips.filter(live)) {
        if (STILL.test(c.file) || !c.file) continue;
        const s = Math.max(c.start, from), e = Math.min(c.start + c.dur, to);
        const d = n(e - s), at = n(s - from);
        const i = inputs.length;
        inputs.push(['-ss', `${n(Math.max(c.in + (s - c.start) * c.speed, 0))}`, '-t', `${n(d * c.speed + 0.05)}`, '-i', c.file]);
        const tempo = c.speed !== 1 ? `,atempo=${n(Math.min(Math.max(c.speed, 0.5), 2))}` : '';
        L.push(`[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo${tempo},atrim=duration=${d},afade=t=in:d=0.005,afade=t=out:st=${n(Math.max(d - 0.005, 0))}:d=0.005,volume=${n(10 ** ((c.gainDb || 0) / 20))},adelay=${Math.round(at * 1000)}:all=1[a${i}]`);
        parts.push(`[a${i}]`);
      }
    }
    L.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${len}[asil]`);
    L.push(`[asil]${parts.join('')}amix=inputs=${parts.length + 1}:normalize=0:duration=first,atrim=duration=${len}[aout]`);
    audio = '[aout]';
  }
  return { inputs, graph: L.join(';\n'), video: '[vout]', audio, len, lifted, drawn, size: { W, H, fps } };
}

/** Media the timeline needs that is not on this computer → [{ id, name, file }]. exists: (path) => boolean. */
export function missingMedia(model, exists) {
  const seen = new Map();
  for (const c of allClips(model)) if (c.type === 'media' && c.file && !exists(c.file)) seen.set(c.file, { id: c.id, name: c.fileName, file: c.file });
  return [...seen.values()];
}

/**
 * Relink: point each clip at a file in the creator's media folder. Match by file name (case-insensitive), then by name
 * without extension (Premiere's Project Manager renames trimmed media "<name>_1.mov"), and when several match, by the
 * length closest to what the clip needs. files: [{ path, name, dur }] → { relinked: n, unmatched: [names] }.
 */
export function relink(model, files) {
  const stem = (s) => String(s).toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/_\d+$/, '');
  let relinked = 0;
  const unmatched = new Set();
  for (const c of allClips(model)) {
    if (c.type !== 'media' || !c.fileName) continue;
    const need = c.in + c.dur * c.speed;
    let cands = files.filter((f) => f.name.toLowerCase() === c.fileName.toLowerCase());
    if (!cands.length) cands = files.filter((f) => stem(f.name) === stem(c.fileName));
    if (!cands.length) { unmatched.add(c.fileName); continue; }
    cands.sort((a, b) => Math.abs((a.dur ?? need) - need) - Math.abs((b.dur ?? need) - need));
    c.file = cands[0].path;
    relinked++;
  }
  return { relinked, unmatched: [...unmatched] };
}
