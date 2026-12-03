// The match check (phase 2): does our rebuild of the creator's timeline look like the video they uploaded? Every fix that
// rebuilds picture from the project must pass it first. Shots that fail are lifted from the upload when we render, and
// notes on them go back to the editor. Pure parts here; bin/retti-project.mjs runs ffmpeg.
//
// How: the rebuild and the upload, both shrunk to 320x180 grey at 5 frames a second, cut into 16x9 tiles of 20 px. A frame's score is
// its WORST tile's mean difference (0-255): a whole-frame score missed a lower third (tested 3 Dec 2026), a tile does not.
// Each shot (what is on screen between two edges, a title over a clip counting as part of it) gets the median of its
// frames, skipping one frame at each end (a cut one frame off is not a failed shot). The bar comes from the video itself:
// three times the 25th percentile of all its frames (the encoders' own noise, since most shots rebuild right), never under
// 4. On the test media clean shots scored 0.3-0.8 and a small lower third 7.2 (bar 4); grainy footage raises the floor.
import { allClips } from './timeline.js';

export const MIN_BAR = 4;
export const barFor = (scores) => { const s = scores.filter((x) => x != null).sort((a, b) => a - b); return Math.max(MIN_BAR, s.length ? 3 * s[Math.floor(s.length / 4)] : MIN_BAR); };
export const CHECK = { w: 320, h: 180, fps: 5, tx: 16, ty: 9 };

/** Two raw grey frame streams (w*h bytes a frame) → each frame's worst tile mean difference. */
export function frameDiffs(a, b, { w = CHECK.w, h = CHECK.h, tx = CHECK.tx, ty = CHECK.ty } = {}) {
  const size = w * h, frames = Math.min(Math.floor(a.length / size), Math.floor(b.length / size));
  const tw = Math.floor(w / tx), th = Math.floor(h / ty), out = new Array(frames);
  for (let f = 0; f < frames; f++) {
    const o = f * size;
    let worst = 0;
    for (let j = 0; j < ty; j++) for (let i = 0; i < tx; i++) {
      let s = 0;
      for (let y = j * th; y < (j + 1) * th; y++) for (let x = i * tw; x < (i + 1) * tw; x++) s += Math.abs(a[o + y * w + x] - b[o + y * w + x]);
      worst = Math.max(worst, s / (tw * th));
    }
    out[f] = Math.round(worst * 10) / 10;
  }
  return out;
}

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** The shots: where the top visible video clip changes. → [{ ids, start, end, top }] */
export function shots(model, from = 0, to = model.duration) {
  const vt = model.tracks.filter((t) => t.kind === 'video');
  const edges = new Set([from, to]);
  for (const c of allClips(model)) if (c.kind === 'video' && c.enabled) { for (const x of [c.start, c.start + c.dur]) if (x > from && x < to) edges.add(Math.round(x * 1e4) / 1e4); }
  const ts = [...edges].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < ts.length - 1; i++) {
    const mid = (ts[i] + ts[i + 1]) / 2;
    const on = vt.flatMap((t) => t.clips.filter((c) => c.enabled && mid >= c.start && mid < c.start + c.dur));
    const top = [...on].reverse().find((c) => c.type === 'media') || null;
    out.push({ start: ts[i], end: ts[i + 1], ids: on.map((c) => c.id), top: top?.id || null });
  }
  // join neighbours with the same clips on screen
  const joined = [];
  for (const s of out) {
    const last = joined[joined.length - 1];
    if (last && last.ids.join() === s.ids.join()) last.end = s.end; else joined.push({ ...s });
  }
  return joined;
}

/**
 * scores: frameDiffs per frame from `from`, at fps. → { shots: [{ start, end, ids, ssim, pass }], pass, lift: [clip ids] }
 * lift is every clip on screen in a failed shot (a title over a failed shot is lifted with it).
 */
export function judge(model, scores, { fps = CHECK.fps, from = 0, to = model.duration, threshold = barFor(scores) } = {}) {
  const res = shots(model, from, to).map((s) => {
    const n0 = Math.round((s.start - from) * fps), n1 = Math.round((s.end - from) * fps), k = n1 - n0 >= 4 ? 1 : 0;
    const a = n0 + k, b = n1 - k;
    const frames = scores.slice(Math.max(a, 0), Math.max(b, a + 1));
    const v = median(frames.length ? frames : scores.slice(Math.round((s.start - from) * fps), Math.round((s.end - from) * fps)));
    return { start: s.start, end: s.end, ids: s.ids, diff: v, pass: v != null && v <= threshold };
  });
  const failed = res.filter((s) => !s.pass);
  const total = res.reduce((x, s) => x + (s.end - s.start), 0) || 1;
  const matched = res.filter((s) => s.pass).reduce((x, s) => x + (s.end - s.start), 0);
  return { shots: res, bar: Math.round(threshold * 10) / 10, pass: !failed.length, matched_pct: Math.round((matched / total) * 1000) / 10, lift: [...new Set(failed.flatMap((s) => s.ids))] };
}
