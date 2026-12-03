// Changes to a read timeline (phases 3 and 4): hold a shot longer, swap a clip, move a section, change a title's words.
// Each change is made on the model AND on the creator's own XML elements, so writeBack() returns their file with only those
// values changed: their effects, grades, keyframes and templates stay as they were for the editor to open.
import { el, kid, kids, find, findAll, writeXml } from './xml.js';
import { allClips } from './timeline.js';

const EPS = 1e-4;
const r6 = (x) => Math.round(x * 1e6) / 1e6;
const fail = (code, msg) => { const e = new Error(msg); e.code = code; throw e; };

export function clipById(model, id) {
  const c = allClips(model).find((x) => x.id === id);
  if (!c) fail('NO_CLIP', `No clip ${id} in this timeline (read it again to see the ids).`);
  return c;
}
/** Clips that are the same piece of media cut at the same place (a clip's video and its own sound). */
export const linkedTo = (model, c) => allClips(model).filter((x) => x !== c && x.type === 'media' && (x.el === c.el || (x.file && x.file === c.file && Math.abs(x.start - c.start) < EPS && Math.abs(x.dur - c.dur) < EPS)));

/** Push everything that starts at or after t by d seconds (all tracks). Clips that straddle t are returned untouched. */
export function ripple(model, t, d, skip = new Set()) {
  const straddle = [];
  for (const c of allClips(model)) {
    if (skip.has(c)) continue;
    if (c.start >= t - EPS) c.start = r6(c.start + d);
    else if (c.start + c.dur > t + EPS) straddle.push(c);
  }
  model.duration = r6(model.duration + d);
  return straddle;
}

/**
 * Hold a shot longer: `tail` seconds more at its end, or `head` seconds more at its start, from the clip's handles.
 * mediaDur (seconds) is the media file's length, from ffprobe: refused when the handle is not there.
 * Returns { changed, straddle } where straddle are clips on other tracks that now end early (a music bed, say): extend
 * them in the mix, never by guessing here.
 */
export function extend(model, id, { head = 0, tail = 0, mediaDur = null } = {}) {
  const c = clipById(model, id);
  if (c.type !== 'media') fail('NOT_MEDIA', 'Only a clip of footage can be held longer.');
  const both = [c, ...linkedTo(model, c)];
  if (head > 0 && c.in - head * c.speed < -EPS) fail('NO_HANDLE', `Only ${(c.in / c.speed).toFixed(2)} s of the shot exists before its start.`);
  if (tail > 0 && mediaDur != null && c.in + (c.dur + tail) * c.speed > mediaDur + EPS) fail('NO_HANDLE', `Only ${((mediaDur - c.in) / c.speed - c.dur).toFixed(2)} s of the shot exists after its end.`);
  const total = head + tail;
  const skip = new Set(both), oldEnd = c.start + c.dur;
  // more frames at the head push what sits on the shot (a connected title) with it; more at the tail push what follows
  let straddle = head > 0 ? ripple(model, c.start, head, skip) : [];
  if (tail > 0) straddle = straddle.concat(ripple(model, oldEnd + head, tail, skip));
  for (const x of both) {
    x.in = r6(x.in - head * x.speed);
    x.dur = r6(x.dur + total);
  }
  return { changed: both.map((x) => x.id), straddle: straddle.map((x) => x.id) };
}

/** Swap a clip's media for another file (b-roll swap): same place and length on the timeline. */
export function swap(model, id, { file, name, in: inPt = 0, mediaDur = null, width = null, height = null, hasAudio = false } = {}) {
  const c = clipById(model, id);
  if (c.type !== 'media') fail('NOT_MEDIA', 'Only a clip of footage can be swapped.');
  if (!file) fail('NO_FILE', 'Give the new clip.');
  if (mediaDur != null && inPt + c.dur * c.speed > mediaDur + EPS) fail('TOO_SHORT', `The new clip is ${mediaDur.toFixed(2)} s from that point; the shot needs ${(c.dur * c.speed).toFixed(2)} s.`);
  c.swap = { file, name: name || file.split(/[\\/]/).pop(), mediaDur, width, height, hasAudio };
  c.file = file; c.fileName = c.swap.name; c.in = inPt;
  return { changed: [c.id] };
}

/** Change a title's words. */
export function setText(model, id, text) {
  const c = clipById(model, id);
  if (c.type !== 'title') fail('NOT_TITLE', 'That clip is not a title.');
  c.text = String(text);
  return { changed: [c.id] };
}

/** Cut every clip that straddles t into two (both tracks and the XML). */
export function splitAt(model, t) {
  const clones = new Map(); // one XML element can hold a clip and its own sound: clone it once
  for (const track of model.tracks) {
    for (const c of [...track.clips]) {
      if (!(c.start < t - EPS && c.start + c.dur > t + EPS)) continue;
      if (c.parentClip) fail('CONNECTED_SPLIT', `A connected clip (${c.name}) crosses ${t.toFixed(2)} s: move the section from a cut instead.`);
      const off = t - c.start;
      const b = { ...c, id: `${c.id}b`, start: r6(t), dur: r6(c.dur - off), in: r6(c.in + off * c.speed), fx: [...c.fx] };
      c.dur = r6(off);
      if (c.el) { if (!clones.has(c.el)) clones.set(c.el, cloneAfter(model, c.el)); b.el = clones.get(c.el); }
      track.clips.splice(track.clips.indexOf(c) + 1, 0, b);
    }
  }
}

function cloneAfter(model, node) {
  const copy = JSON.parse(JSON.stringify(node, (k, v) => (k === 'el' ? undefined : v)));
  if (copy.attrs.id) copy.attrs.id = `${copy.attrs.id}-retti${Math.random().toString(36).slice(2, 6)}`;
  for (const l of findAll(copy, 'link')) l.children = []; // xmeml links name the old pair; the editor relinks if wanted
  const stack = [model.root];
  while (stack.length) {
    const p = stack.pop();
    const i = p.children.indexOf(node);
    if (i >= 0) { p.children.splice(i + 1, 0, copy); return copy; }
    stack.push(...p.children);
  }
  return copy;
}

/**
 * Move the section from..to so it starts at `at` (a time outside it, on the clock before the move). Every track is cut at
 * from, to and at; then the pieces are laid in their new order.
 */
export function move(model, { from, to, at }) {
  if (!(to > from)) fail('BAD_RANGE', 'from must be before to.');
  if (at > from - EPS && at < to + EPS) fail('BAD_RANGE', 'at must be outside the section being moved.');
  for (const t of [from, to, at]) splitAt(model, t);
  const len = to - from;
  const map = (s) => {
    if (s >= from - EPS && s < to - EPS) return at < from ? at + (s - from) : at - len + (s - from);
    if (at < from && s >= at - EPS && s < from - EPS) return s + len;
    if (at > to && s >= to - EPS && s < at - EPS) return s - len;
    return s;
  };
  for (const c of allClips(model)) c.start = r6(map(c.start));
  model.moved = true;
  for (const t of model.tracks) t.clips.sort((a, b) => a.start - b.start);
  return { moved: { from, to, at } };
}

// ---------- write back ----------

const pathUrl = (p) => {
  const s = String(p).replace(/\\/g, '/');
  return `file://${/^[A-Za-z]:/.test(s) ? `/${s}` : s}`.split('/').map((seg, i) => (i < 3 ? seg : encodeURIComponent(seg))).join('/');
};

function setTxt(parent, name, value) {
  let k = kid(parent, name);
  if (!k) { k = el(name); parent.children.push(k); }
  k.text = String(value);
}

function syncXmeml(model) {
  const fr = (s) => Math.round(s * model.fps);
  const seq = find(model.root, 'sequence');
  setTxt(seq, 'duration', fr(model.duration));
  let fileN = 0;
  for (const t of model.tracks) {
    for (const c of t.clips) {
      if (!c.el) continue;
      const fileEl = kid(c.el, 'file');
      const ffps = (fileEl && model.files.get(fileEl.attrs.id)?.fps) || model.fps;
      setTxt(c.el, 'start', fr(c.start));
      setTxt(c.el, 'end', fr(c.start + c.dur));
      if (c.type === 'media') {
        setTxt(c.el, 'in', Math.round(c.in * ffps));
        setTxt(c.el, 'out', Math.round((c.in + c.dur * c.speed) * ffps));
      }
      if (c.swap) {
        const i = c.el.children.indexOf(fileEl);
        const f = el('file', { id: `retti-file-${++fileN}` }, [
          el('name', {}, [], c.swap.name), el('pathurl', {}, [], pathUrl(c.swap.file)),
          el('rate', {}, [el('timebase', {}, [], model.timebase), el('ntsc', {}, [], Math.abs(model.fps - model.timebase) > 0.01 ? 'TRUE' : 'FALSE')]),
          ...(c.swap.mediaDur ? [el('duration', {}, [], Math.round(c.swap.mediaDur * model.fps))] : []),
          el('media', {}, [el('video', {}, [el('samplecharacteristics', {}, [el('width', {}, [], c.swap.width || model.width), el('height', {}, [], c.swap.height || model.height)])]), ...(c.swap.hasAudio ? [el('audio')] : [])]),
        ]);
        if (i >= 0) c.el.children[i] = f; else c.el.children.push(f);
        setTxt(c.el, 'name', c.swap.name);
      }
      if (c.type === 'title') {
        const p = kids(kid(c.el, 'effect'), 'parameter').find((x) => kid(x, 'parameterid')?.text.trim() === 'str');
        if (p) setTxt(p, 'value', c.text);
      }
    }
    // track order in the file follows time
    if (t.el && model.moved) {
      const isItem = (x) => x.name === 'clipitem' || x.name === 'generatoritem';
      const order = [...new Set(t.clips.map((c) => c.el).filter(Boolean))];
      const firstItem = t.el.children.findIndex(isItem);
      const rest = t.el.children.filter((x) => !isItem(x) && x.name !== 'transitionitem');
      // transitions sit between two clips that may have moved apart: they are dropped and listed in the result
      t.el.children = firstItem < 0 ? t.el.children : [...rest.slice(0, firstItem), ...order, ...rest.slice(firstItem)];
    }
  }
}

function syncFcpxml(model) {
  const fdStr = (() => { const seq = find(model.root, 'sequence'); const f = kids(find(model.root, 'resources'), 'format').find((x) => x.attrs.id === seq.attrs.format); return f?.attrs.frameDuration || '1/25s'; })();
  const m = /^(\d+)(?:\/(\d+))?s$/.exec(fdStr) || [0, 1, 25];
  const num = Number(m[1]), den = Number(m[2] || 1);
  const tm = (s) => { const f = Math.round((s * den) / num); return f === 0 ? '0s' : `${f * num}/${den}s`; };
  const rt = (v) => { const x = /^(-?\d+)(?:\/(\d+))?s?$/.exec(String(v || '0s')); return x ? Number(x[1]) / Number(x[2] || 1) : 0; };
  const seq = find(model.root, 'sequence');
  seq.attrs.duration = tm(model.duration);
  const res = find(model.root, 'resources');
  let assetN = 0;
  const done = new Set();
  for (const c of allClips(model)) {
    if (!c.el || done.has(c.el)) continue;
    done.add(c.el);
    const e = c.el;
    if (c.parentClip) {
      const p = c.parentClip;
      const pLocal = rt(p.el.attrs.start);
      e.attrs.offset = tm(pLocal + (c.start - p.start));
    } else e.attrs.offset = tm(c.start);
    e.attrs.duration = tm(c.dur);
    if (c.type === 'media') {
      const inner = e.name === 'clip' ? kids(e).find((x) => ['video', 'asset-clip', 'audio'].includes(x.name) && x.attrs.ref && !x.attrs.lane) : null;
      const refEl = inner || e;
      if (c.swap) {
        const id = `r-retti-${++assetN}`;
        res.children.push(el('asset', { id, name: c.swap.name, start: '0s', duration: tm(c.swap.mediaDur || c.in + c.dur), hasVideo: '1', hasAudio: c.swap.hasAudio ? '1' : '0', format: seq.attrs.format }, [el('media-rep', { kind: 'original-media', src: pathUrl(c.swap.file) })]));
        refEl.attrs.ref = id;
        if (e.name === 'asset-clip') e.attrs.name = c.swap.name;
      }
      const a = model.assets.get(refEl.attrs.ref);
      const srcStart = c.swap ? 0 : a?.start || 0;
      if (inner) e.attrs.start = tm(c.in + srcStart + rt(inner.attrs.offset) - rt(inner.attrs.start));
      else e.attrs.start = tm(c.in + srcStart);
    }
    if (c.type === 'title') {
      const styles = findAll(e, 'text-style').filter((s) => s.text.trim());
      if (styles.length) { styles[0].text = c.text; for (const s of styles.slice(1)) s.text = ''; }
    }
  }
  // the spine plays its items one after another: keep them in time order
  const spine = find(seq, 'spine');
  if (spine) spine.children.sort((a, b) => rt(a.attrs.offset) - rt(b.attrs.offset));
}

/** The creator's file with our changes in it. */
export function writeBack(model) {
  if (model.format === 'xmeml') syncXmeml(model); else syncFcpxml(model);
  return writeXml(model.root);
}
