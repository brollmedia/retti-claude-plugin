#!/usr/bin/env node
// Fixes from the creator's project files, on their computer (docs/project-files-plan-2026-12-03.html in youtube-puppeteer).
// Prints one JSON object per run: { ok, ... } or { ok: false, code, error }.
//
// Audio on stems (phase 1)
//   mix     --plan plan.json --video version.mp4 --out v2.mp4 [--words words.json]
//           Builds the new soundtrack from the stems (bin/project/mix.js lists the ops), matches its loudness to the
//           version's own, and lays it under the untouched picture (video copied, not re-encoded).
// The project (phases 2 to 4). A job keeps a small state file: { xml, media, edits: [] }; every command re-reads the
// creator's XML and replays the edits, so nothing is lost between runs.
//   read    --xml timeline.xml [--media <folder of clips>] [--state job.json]   the timeline, relinked, with clip ids
//   check   --state job.json --video version.mp4 [--from s --to s] [--out check.json]   the match check, per shot
//   edit    --state job.json --op extend --clip c4 [--head s] [--tail s]
//           --op swap --clip c7 --file new.mov [--in s]        --op move --from s --to s --at s
//           --op text --clip c9 --text "New words"
//   render  --state job.json --from s --to s --out section.mp4 [--check check.json --video version.mp4] [--audio none]
//           [--fonts <folder>] [--small]                        the stretch rebuilt from the clips, failed shots lifted
//   write   --state job.json --out timeline-v2.xml               the creator's own file with only our changes in it
// Needs ffmpeg and ffprobe on the PATH (or FFMPEG / FFPROBE).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { readTimeline, summary, allClips } from './project/timeline.js';
import { buildMix, mixArgs, speechSpans } from './project/mix.js';
import { buildRender, relink, missingMedia } from './project/render.js';
import { frameDiffs, judge, CHECK } from './project/check.js';
import { extend, swap, move, setText, writeBack } from './project/edit.js';

const FF = process.env.FFMPEG || 'ffmpeg', FP = process.env.FFPROBE || 'ffprobe';
const [cmd, ...rest] = process.argv.slice(2);
const flag = (k, d = null) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : d; };
const has = (k) => rest.includes(`--${k}`);
const num = (k, d = null) => { const v = flag(k); if (v == null) return d; const x = Number(v); if (!Number.isFinite(x)) fail('BAD_ARG', `--${k} must be a number`); return x; };
const out = (o) => process.stdout.write(`${JSON.stringify(o, null, 2)}\n`);
function fail(code, error, extra = {}) { out({ ok: false, code, error, ...extra }); process.exit(1); }
const need = (k) => flag(k) ?? fail('BAD_ARG', `--${k} is needed`);

function run(bin, args, { quiet = true } = {}) {
  const r = spawnSync(bin, args, { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.error) fail('NO_FFMPEG', `${bin} could not start (${r.error.code}). Install ffmpeg or set ${bin === FP ? 'FFPROBE' : 'FFMPEG'}.`);
  if (r.status !== 0) fail('FFMPEG_FAILED', `${bin} failed`, { stderr: String(r.stderr).split('\n').slice(-12).join('\n') });
  return quiet ? r : r;
}
const ffMajor = () => Number((/version (?:n)?(\d+)/.exec(spawnSync(FF, ['-version'], { encoding: 'utf8' }).stdout || '') || [])[1] || 6);
const scriptFlag = () => (ffMajor() >= 7 ? '-/filter_complex' : '-filter_complex_script');
const probe = (f) => {
  const r = spawnSync(FP, ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height,r_frame_rate', '-of', 'json', f], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const j = JSON.parse(r.stdout || '{}');
  const v = (j.streams || []).find((s) => s.codec_type === 'video');
  const [a, b] = String(v?.r_frame_rate || '0/1').split('/').map(Number);
  return { dur: Number(j.format?.duration) || null, width: v?.width || null, height: v?.height || null, fps: b ? a / b : null, hasAudio: (j.streams || []).some((s) => s.codec_type === 'audio'), hasVideo: !!v };
};
const loudness = (f) => {
  const r = spawnSync(FF, ['-hide_banner', '-nostats', '-i', f, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const m = /I:\s+(-?[\d.]+) LUFS[\s\S]*?Peak:\s+(-?[\d.]+|-inf) dBFS/.exec(r.stderr || '');
  return m ? { lufs: Number(m[1]), peak: Number(m[2]) } : null;
};
const tmp = (name) => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'retti-')), name);
const MEDIA_RE = /\.(mov|mp4|m4v|mxf|mkv|avi|webm|mts|m2ts|wav|aif|aiff|mp3|m4a|flac|png|jpe?g|tiff?|psd)$/i;

function listMedia(dir) {
  const outList = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (MEDIA_RE.test(e.name)) outList.push(p); } };
  walk(dir);
  return outList.map((p) => ({ path: p, name: path.basename(p), dur: probe(p)?.dur ?? null }));
}

function loadJob(statePath) {
  const st = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  const model = readTimeline(fs.readFileSync(st.xml, 'utf8'));
  if (st.media) relink(model, st.media_files || listMedia(st.media));
  for (const e of st.edits || []) applyEdit(model, e);
  return { st, model };
}
function applyEdit(model, e) {
  if (e.op === 'extend') return extend(model, e.clip, { head: e.head || 0, tail: e.tail || 0, mediaDur: e.mediaDur ?? null });
  if (e.op === 'swap') return swap(model, e.clip, e);
  if (e.op === 'move') return move(model, e);
  if (e.op === 'text') return setText(model, e.clip, e.text);
  throw Object.assign(new Error(`Unknown edit ${e.op}`), { code: 'BAD_OP' });
}

function main() {
  try {
    if (cmd === 'mix') return cmdMix();
    if (cmd === 'read') return cmdRead();
    if (cmd === 'check') return cmdCheck();
    if (cmd === 'edit') return cmdEdit();
    if (cmd === 'render') return cmdRender();
    if (cmd === 'write') return cmdWrite();
    fail('BAD_COMMAND', 'Commands: mix, read, check, edit, render, write (see the top of this file).');
  } catch (e) { fail(e.code || 'ERROR', e.message); }
}

function cmdMix() {
  const plan = JSON.parse(fs.readFileSync(need('plan'), 'utf8'));
  const video = need('video'), dest = need('out');
  const info = probe(video);
  if (!info?.dur) fail('BAD_VIDEO', 'Could not read the version.');
  plan.duration = plan.duration || info.dur;
  const words = flag('words') || plan.words;
  if (words && !plan.speech) plan.speech = speechSpans(JSON.parse(fs.readFileSync(words, 'utf8')));
  const built = buildMix(plan);
  const g = tmp('mix.graph'); fs.writeFileSync(g, built.graph);
  const wav = tmp('mix.wav');
  run(FF, mixArgs(built, g, wav, { scriptFlag: scriptFlag() }));
  // the version's own loudness is the target: the stems summed are rarely the editor's master
  const target = loudness(video), got = loudness(wav);
  const gain = target && got ? Math.round((target.lufs - got.lufs) * 100) / 100 : 0;
  run(FF, ['-hide_banner', '-y', '-i', video, '-i', wav, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy',
    '-af', `volume=${gain}dB,alimiter=limit=0.891:level=false`, '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-shortest', '-movflags', '+faststart', dest]);
  const final = loudness(dest);
  out({ ok: true, out: dest, ops: plan.ops.length, loudness: { version: target, new: final, gain_db: gain }, graph: g });
}

function cmdRead() {
  const xml = need('xml');
  const model = readTimeline(fs.readFileSync(xml, 'utf8'));
  const media = flag('media');
  let rl = null, files = null;
  if (media) { files = listMedia(media); rl = relink(model, files); }
  const missing = missingMedia(model, (p) => fs.existsSync(p));
  const statePath = flag('state');
  if (statePath) fs.writeFileSync(statePath, JSON.stringify({ xml: path.resolve(xml), media: media ? path.resolve(media) : null, media_files: files, edits: [] }, null, 2));
  out({ ok: true, ...summary(model), relink: rl, missing, state: statePath });
}

function cmdCheck() {
  const { model } = loadJob(need('state'));
  const video = need('video');
  const from = num('from', 0), to = num('to', model.duration);
  const missing = missingMedia(model, (p) => fs.existsSync(p));
  if (missing.length) fail('MEDIA_MISSING', `${missing.length} clip file(s) are not on this computer: ask the creator for them, or run read with --media.`, { missing });
  // the rebuild at the timeline's own size (so titles sit where they would), kept for the creator to look at
  const r = buildRender(model, { from, to, width: Math.min(model.width, 640), height: Math.round((Math.min(model.width, 640) * model.height) / model.width / 2) * 2, audio: 'none' });
  const g = tmp('check.graph'); fs.writeFileSync(g, r.graph);
  const rebuilt = tmp('rebuilt.mp4');
  run(FF, ['-hide_banner', '-y', ...r.inputs.flat(), scriptFlag(), g, '-map', '[vout]', '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', rebuilt]);
  const grey = (args) => spawnSync(FF, ['-hide_banner', '-loglevel', 'error', ...args, '-vf', `fps=${CHECK.fps},scale=${CHECK.w}:${CHECK.h}:flags=area,format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 }).stdout;
  const a = grey(['-i', rebuilt]), b = grey(['-ss', `${from}`, '-t', `${to - from}`, '-i', video]);
  if (!a?.length || !b?.length) fail('CHECK_FAILED', 'Could not read the rebuild or the upload for the check.');
  const res = judge(model, frameDiffs(a, b), { from, to });
  const o = flag('out');
  if (o) fs.writeFileSync(o, JSON.stringify(res, null, 2));
  out({ ok: true, ...res, rebuilt, out: o });
}

function cmdEdit() {
  const sp = need('state');
  const { st, model } = loadJob(sp);
  const op = need('op');
  const e = { op };
  if (op === 'extend') { Object.assign(e, { clip: need('clip'), head: num('head', 0), tail: num('tail', 0) }); const c = allClips(model).find((x) => x.id === e.clip); if (c?.file && fs.existsSync(c.file)) e.mediaDur = probe(c.file)?.dur ?? null; }
  else if (op === 'swap') { const f = path.resolve(need('file')); const p = probe(f); Object.assign(e, { clip: need('clip'), file: f, in: num('in', 0), mediaDur: p?.dur ?? null, width: p?.width, height: p?.height, hasAudio: p?.hasAudio }); }
  else if (op === 'move') Object.assign(e, { from: num('from'), to: num('to'), at: num('at') });
  else if (op === 'text') Object.assign(e, { clip: need('clip'), text: need('text') });
  else fail('BAD_OP', 'op is extend, swap, move or text');
  const result = applyEdit(model, e); // throws (and saves nothing) when the change cannot be made
  st.edits = [...(st.edits || []), e];
  fs.writeFileSync(sp, JSON.stringify(st, null, 2));
  out({ ok: true, edit: e, result, duration: model.duration });
}

function cmdRender() {
  const { model } = loadJob(need('state'));
  const dest = need('out');
  const from = num('from', 0), to = num('to', model.duration);
  const chk = flag('check') ? JSON.parse(fs.readFileSync(flag('check'), 'utf8')) : null;
  const video = flag('video');
  if (chk?.lift?.length && !video) fail('BAD_ARG', '--video (the creator\'s upload) is needed to lift the shots the check failed');
  const fontsDir = flag('fonts');
  const fonts = {};
  if (fontsDir) for (const f of fs.readdirSync(fontsDir)) if (/\.(ttf|otf)$/i.test(f)) fonts[f.replace(/\.(ttf|otf)$/i, '').replace(/[-_](Regular|Bold|Medium|Black|Light|SemiBold|ExtraBold)$/i, '')] = path.join(fontsDir, f);
  const small = has('small');
  const r = buildRender(model, { from, to, lift: chk ? { video, ids: chk.lift } : null, audio: flag('audio') === 'none' ? 'none' : 'timeline', fonts, font: Object.values(fonts)[0], ...(small ? { width: 1280, height: Math.round((1280 * model.height) / model.width / 2) * 2 } : {}) });
  const g = tmp('render.graph'); fs.writeFileSync(g, r.graph);
  const args = ['-hide_banner', '-y', ...r.inputs.flat(), scriptFlag(), g, '-map', r.video, ...(r.audio ? ['-map', r.audio, '-c:a', 'aac', '-b:a', '320k'] : []),
    '-c:v', 'libx264', '-crf', small ? '20' : '16', '-preset', small ? 'veryfast' : 'slow', '-pix_fmt', 'yuv420p', '-r', `${model.fps}`, '-movflags', '+faststart', dest];
  run(FF, args);
  out({ ok: true, out: dest, from, to, seconds: r.len, lifted: r.lifted, titles_drawn: r.drawn, note: r.drawn.length ? 'Titles were drawn as plain text: a template\'s animation and look are not rebuilt. Send them as a draft.' : undefined });
}

function cmdWrite() {
  const { model } = loadJob(need('state'));
  const dest = need('out');
  fs.writeFileSync(dest, writeBack(model));
  out({ ok: true, out: dest, format: model.format, duration: model.duration, open_with: model.format === 'xmeml' ? 'Premiere: File > Import. Resolve: File > Import > Timeline.' : 'Final Cut: File > Import > XML.' });
}

main();
