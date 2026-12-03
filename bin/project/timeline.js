// Read an editing project's timeline export into one simple model (phase 2 of docs/project-files-plan-2026-12-03.html in
// youtube-puppeteer). Two formats:
//   xmeml   Final Cut Pro 7 XML: what Premiere Pro (File > Export > Final Cut Pro XML) and DaVinci Resolve (Export Timeline)
//           write. Frame counts at the sequence's timebase; NTSC timebases run at 1000/1001.
//   fcpxml  Final Cut Pro X (File > Export XML), also Resolve. Rational seconds ("1001/30000s"); connected clips sit on
//           lanes and their offset is in their parent's own time.
// The model (all times in seconds on the sequence clock unless said):
//   { format, name, fps, width, height, duration, tracks: [{ id: 'V1'|'A2', kind: 'video'|'audio', clips }], warnings }
//   clip: { id, type: 'media'|'title'|'generator', name, file, start, dur, in (seconds into the media file), speed,
//           enabled, gainDb, text, effect, fx: [what the export carries that we do not rebuild], el (the XML element) }
// `fx` is what makes a rebuild differ from the creator's own render: the match check (check.js) is the judge, not this list.
import { parseXml, kids, kid, txt, find, findAll } from './xml.js';

const round = (x) => Math.round(x * 1e6) / 1e6;

export function detectFormat(text) {
  const head = String(text).slice(0, 4000);
  if (/<fcpxml[\s>]/.test(head)) return 'fcpxml';
  if (/<xmeml[\s>]/.test(head)) return 'xmeml';
  return null;
}

export function readTimeline(text) {
  const f = detectFormat(text);
  if (f === 'xmeml') return readXmeml(text);
  if (f === 'fcpxml') return readFcpxml(text);
  const e = new Error('Not a timeline export we read: send Premiere or Resolve "Final Cut Pro XML", or Final Cut "Export XML" (FCPXML).');
  e.code = 'UNKNOWN_FORMAT';
  throw e;
}

/** file://localhost/C%3a/x.mov, file:///Users/x.mov → a plain path. */
export function pathFromUrl(u) {
  if (!u) return '';
  let p = String(u).trim().replace(/^file:\/\/(localhost)?/i, '');
  try { p = decodeURIComponent(p); } catch { /* leave as is */ }
  if (/^\/[A-Za-z]:[\\/]/.test(p)) p = p.slice(1);
  return p;
}
export const baseName = (p) => String(p || '').split(/[\\/]/).pop();

// ---------- FCP7 XML (xmeml) ----------

function rateOf(el) {
  const r = kid(el, 'rate');
  const tb = Number(txt(r, 'timebase')) || 0;
  return tb ? (txt(r, 'ntsc').toUpperCase() === 'TRUE' ? (tb * 1000) / 1001 : tb) : 0;
}

export function readXmeml(text) {
  const root = parseXml(text);
  const seq = find(root, 'sequence');
  if (!seq) throw Object.assign(new Error('This XML has no sequence in it.'), { code: 'NO_SEQUENCE' });
  const fps = rateOf(seq) || 25;
  const sc = find(find(kid(seq, 'media'), 'format'), 'samplecharacteristics');
  const model = {
    format: 'xmeml', name: txt(seq, 'name'), fps, timebase: Number(txt(kid(seq, 'rate'), 'timebase')) || Math.round(fps),
    width: Number(txt(sc, 'width')) || 1920, height: Number(txt(sc, 'height')) || 1080,
    duration: (Number(txt(seq, 'duration')) || 0) / fps, tracks: [], warnings: [], root,
  };
  // Files are defined once (with children) and referred to by id after.
  const files = new Map();
  for (const f of findAll(root, 'file')) {
    if (!f.attrs.id || !f.children.length) continue;
    files.set(f.attrs.id, { id: f.attrs.id, name: txt(f, 'name'), path: pathFromUrl(txt(f, 'pathurl')), fps: rateOf(f) || fps, frames: Number(txt(f, 'duration')) || 0 });
  }
  model.files = files;
  const media = kid(seq, 'media');
  let n = 0;
  for (const kind of ['video', 'audio']) {
    kids(kid(media, kind), 'track').forEach((tr, ti) => {
      const track = { id: `${kind === 'video' ? 'V' : 'A'}${ti + 1}`, kind, clips: [], el: tr, enabled: txt(tr, 'enabled').toUpperCase() !== 'FALSE' };
      const items = tr.children.filter((c) => ['clipitem', 'generatoritem', 'transitionitem'].includes(c.name));
      items.forEach((it, k) => {
        if (it.name === 'transitionitem') return;
        let start = Number(txt(it, 'start')), end = Number(txt(it, 'end'));
        const inF = Number(txt(it, 'in')) || 0, outF = Number(txt(it, 'out')) || 0;
        // -1 means "inside a transition": the transition's own edges say where the clip sits.
        if (start < 0) { const t = items[k - 1]; start = t?.name === 'transitionitem' ? Number(txt(t, 'start')) : end - (outF - inF); }
        if (end < 0) { const t = items[k + 1]; end = t?.name === 'transitionitem' ? Number(txt(t, 'end')) : start + (outF - inF); }
        const fx = [];
        let speed = 1, gainDb = 0, effectName = '', textVal = '';
        for (const f of kids(it, 'filter')) {
          const ef = kid(f, 'effect'); const id = txt(ef, 'effectid'), nm = txt(ef, 'name');
          if (txt(f, 'enabled').toUpperCase() === 'FALSE') continue;
          if (id === 'timeremap') { const p = kids(ef, 'parameter').find((x) => txt(x, 'parameterid') === 'speed'); speed = (Number(txt(p, 'value')) || 100) / 100; }
          else if (id === 'audiolevels') { const p = kids(ef, 'parameter').find((x) => txt(x, 'parameterid') === 'level'); const v = Number(txt(p, 'value')); if (v > 0) gainDb = 20 * Math.log10(v); if (find(p, 'keyframe')) fx.push('volume keyframes'); }
          else if (id === 'basic' || id === 'opacity') { if (find(ef, 'keyframe')) fx.push(`${nm || id} keyframes`); }
          else fx.push(nm || id);
        }
        if (it.name === 'generatoritem') {
          const ef = kid(it, 'effect'); effectName = txt(ef, 'name') || txt(ef, 'effectid');
          const p = kids(ef, 'parameter').find((x) => txt(x, 'parameterid') === 'str');
          textVal = txt(p, 'value');
        }
        const fileEl = kid(it, 'file');
        const file = fileEl ? files.get(fileEl.attrs.id) : null;
        const ffps = file?.fps || fps;
        if (fileEl && !file) model.warnings.push(`${txt(it, 'name')}: its media is not in the XML`);
        if (it.attrs.id && find(it, 'sequence')) fx.push('nested sequence');
        track.clips.push({
          id: `c${++n}`, type: it.name === 'generatoritem' ? (textVal ? 'title' : 'generator') : 'media', name: txt(it, 'name'),
          file: file ? (file.path || file.name) : '', fileName: file ? file.name || baseName(file.path) : '',
          start: round(start / fps), dur: round((end - start) / fps), in: round(inF / ffps), speed,
          enabled: txt(it, 'enabled').toUpperCase() !== 'FALSE' && track.enabled, gainDb: round(gainDb), text: textVal, effect: effectName, fx, el: it,
        });
      });
      model.tracks.push(track);
    });
  }
  return model;
}

// ---------- FCPXML ----------

/** "1001/30000s", "10s", "0s" → seconds. */
export function rt(v) {
  if (v == null || v === '') return 0;
  const m = /^(-?\d+)(?:\/(\d+))?s?$/.exec(String(v).trim());
  if (!m) return Number.parseFloat(v) || 0;
  return Number(m[1]) / (m[2] ? Number(m[2]) : 1);
}

export function readFcpxml(text) {
  const root = parseXml(text);
  const res = find(root, 'resources');
  const formats = new Map(), assets = new Map(), effects = new Map();
  for (const f of kids(res, 'format')) formats.set(f.attrs.id, f.attrs);
  for (const a of kids(res, 'asset')) {
    const rep = kids(a, 'media-rep').find((m) => (m.attrs.kind || 'original-media') === 'original-media');
    const src = pathFromUrl(a.attrs.src || rep?.attrs.src || '');
    assets.set(a.attrs.id, { id: a.attrs.id, name: a.attrs.name || baseName(src), path: src, start: rt(a.attrs.start), dur: rt(a.attrs.duration), hasVideo: a.attrs.hasVideo === '1', hasAudio: a.attrs.hasAudio === '1', el: a });
  }
  for (const e of kids(res, 'effect')) effects.set(e.attrs.id, { name: e.attrs.name, uid: e.attrs.uid });
  const seq = find(root, 'sequence');
  if (!seq) throw Object.assign(new Error('This FCPXML has no project timeline in it.'), { code: 'NO_SEQUENCE' });
  const fmt = formats.get(seq.attrs.format) || {};
  const fd = rt(fmt.frameDuration) || 1 / 25;
  const project = find(root, 'project');
  const model = {
    format: 'fcpxml', name: project?.attrs.name || '', fps: round(1 / fd), frameDuration: fd,
    width: Number(fmt.width) || 1920, height: Number(fmt.height) || 1080, duration: rt(seq.attrs.duration),
    tracks: [], warnings: [], root, assets, effects,
  };
  const tracks = new Map();
  const trackOf = (kind, lane) => {
    const id = kind === 'video' ? `V${lane + 1}` : `A${lane + 1}`;
    if (!tracks.has(id)) tracks.set(id, { id, kind, clips: [] });
    return tracks.get(id);
  };
  let n = 0;
  const ITEMS = new Set(['asset-clip', 'clip', 'title', 'video', 'audio', 'ref-clip', 'sync-clip', 'mc-clip', 'gap']);

  // tl: where this element's own time zero (its `start`) sits on the sequence clock.
  const visit = (it, tlStart, lane, parentClip = null) => {
    let me = null;
    const push = (track, clip) => { const c = { ...clip, parentClip }; track.clips.push(c); if (!me) me = c; return c; };
    const off = rt(it.attrs.offset), dur = rt(it.attrs.duration), localStart = rt(it.attrs.start);
    const at = tlStart; // this item's first frame on the sequence clock
    const fx = [];
    let speed = 1;
    const tm = kid(it, 'timeMap');
    if (tm) { const p = kids(tm, 'timept'); if (p.length >= 2) { const a = p[0], b = p[p.length - 1]; const dt = rt(b.attrs.time) - rt(a.attrs.time); if (dt > 0) speed = round((rt(b.attrs.value) - rt(a.attrs.value)) / dt); } }
    for (const f of kids(it, 'filter-video')) fx.push(f.attrs.name || effects.get(f.attrs.ref)?.name || 'video effect');
    for (const f of kids(it, 'filter-audio')) fx.push(f.attrs.name || effects.get(f.attrs.ref)?.name || 'audio effect');
    if (kid(it, 'adjust-transform') || kid(it, 'adjust-crop')) fx.push('transform');
    if (['ref-clip', 'mc-clip', 'sync-clip'].includes(it.name)) fx.push(it.name === 'mc-clip' ? 'multicam' : it.name === 'ref-clip' ? 'compound clip' : 'synced clip');
    const vol = kid(it, 'adjust-volume');
    const gainDb = vol ? Number.parseFloat(vol.attrs.amount) || 0 : 0;
    if (vol && find(vol, 'param')) fx.push('volume keyframes');
    const enabled = it.attrs.enabled !== '0';
    let ref = it.attrs.ref, inSrc = localStart;
    if (it.name === 'clip') {
      const inner = kids(it).find((c) => (c.name === 'video' || c.name === 'asset-clip' || c.name === 'audio') && c.attrs.ref && !c.attrs.lane);
      if (inner) { ref = inner.attrs.ref; inSrc = localStart - rt(inner.attrs.offset) + rt(inner.attrs.start); }
    }
    if (it.name === 'title') {
      const t = findAll(it, 'text-style').map((s) => s.text).join('').trim();
      const fontEl = find(it, 'text-style-def');
      const st = fontEl ? find(fontEl, 'text-style') : null;
      push(trackOf('video', Math.max(lane, 0)), {
        id: `c${++n}`, type: 'title', name: it.attrs.name || '', file: '', fileName: '', start: round(at), dur: round(dur), in: 0, speed: 1, enabled,
        gainDb: 0, text: t, effect: effects.get(ref)?.name || 'Title', font: st?.attrs.font || '', fontSize: Number(st?.attrs.fontSize) || 0, fx, el: it,
      });
    } else if (it.name !== 'gap') {
      const a = assets.get(ref);
      if (ref && !a) model.warnings.push(`${it.attrs.name || ref}: its media is not in the export`);
      const base = { name: it.attrs.name || a?.name || '', file: a ? a.path || a.name : '', fileName: a ? a.name : '', start: round(at), dur: round(dur), in: round(inSrc - (a?.start || 0)), speed, enabled, gainDb, text: '', effect: '', fx, el: it };
      const audioOnly = it.name === 'audio' || (a && !a.hasVideo && a.hasAudio);
      if (lane < 0 || audioOnly) push(trackOf('audio', lane < 0 ? -lane : 0), { id: `c${++n}`, type: 'media', ...base });
      else {
        push(trackOf('video', lane), { id: `c${++n}`, type: 'media', ...base });
        if (a?.hasAudio && it.attrs.audioRole !== 'none') push(trackOf('audio', lane), { id: `c${++n}`, type: 'media', linked: true, ...base, fx: [...fx] });
      }
    }
    // connected items: their offset is on this item's own clock
    for (const c of kids(it)) {
      if (!ITEMS.has(c.name) || c.attrs.lane == null) continue;
      if (it.name === 'clip' && !c.attrs.lane) continue;
      visit(c, at + (rt(c.attrs.offset) - localStart), Number(c.attrs.lane), me);
    }
    return off;
  };
  const spine = kid(seq, 'spine');
  for (const it of kids(spine)) {
    if (it.name === 'transition') { model.warnings.push(`a transition at ${rt(it.attrs.offset).toFixed(2)} s`); continue; }
    if (!ITEMS.has(it.name)) continue;
    visit(it, rt(it.attrs.offset), 0);
  }
  model.tracks = [...tracks.values()].sort((a, b) => (a.kind === b.kind ? Number(a.id.slice(1)) - Number(b.id.slice(1)) : a.kind === 'video' ? -1 : 1));
  for (const t of model.tracks) t.clips.sort((a, b) => a.start - b.start);
  if (!model.duration) model.duration = Math.max(0, ...model.tracks.flatMap((t) => t.clips.map((c) => c.start + c.dur)));
  return model;
}

/** Every clip, with its track. */
export const allClips = (model) => model.tracks.flatMap((t) => t.clips.map((c) => Object.assign(c, { track: t.id, kind: t.kind })));

/** What is on screen and heard at time t: the top enabled video clip and every audio clip under it. */
export function at(model, t) {
  const live = (c) => c.enabled && t >= c.start - 1e-6 && t < c.start + c.dur - 1e-6;
  const video = model.tracks.filter((x) => x.kind === 'video').reverse().flatMap((x) => x.clips.filter(live));
  return { video: video[0] || null, under: video.slice(1), audio: model.tracks.filter((x) => x.kind === 'audio').flatMap((x) => x.clips.filter(live)) };
}

/** A plain summary for Claude and the creator: no XML elements. */
export function summary(model) {
  return {
    format: model.format, name: model.name, fps: round(model.fps), width: model.width, height: model.height, duration: round(model.duration),
    tracks: model.tracks.map((t) => ({ id: t.id, kind: t.kind, clips: t.clips.map(({ el, track, kind, parentClip, swap, ...c }) => ({ ...c, ...(parentClip ? { connected_to: parentClip.id } : {}) })) })),
    warnings: model.warnings,
  };
}
