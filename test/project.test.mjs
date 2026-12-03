// node --test test/project.test.mjs   (needs ffmpeg; makes its own tiny clips in a temp folder; plays no sound)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readTimeline, at } from '../bin/project/timeline.js';
import { buildMix, speechSpans, validate } from '../bin/project/mix.js';
import { extend, swap, move, setText, writeBack } from '../bin/project/edit.js';
import { shots, judge, frameDiffs } from '../bin/project/check.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'bin', 'retti-project.mjs');
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'retti-proj-test-'));
const ff = (...a) => { const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
const cli = (...a) => { const r = spawnSync(process.execPath, [CLI, ...a], { encoding: 'utf8', maxBuffer: 1 << 26 }); const j = JSON.parse(r.stdout || '{}'); return j; };
const P = (f) => path.join(D, f);

// Media: A (testsrc, 6 s), B (bars, 6 s), C (mandelbrot, 6 s): 640x360 25 fps with a tone each.
ff('-f', 'lavfi', '-i', 'testsrc=s=640x360:r=25:d=6', '-f', 'lavfi', '-i', 'sine=f=440:d=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', P('A.mov'));
ff('-f', 'lavfi', '-i', 'smptehdbars=s=640x360:r=25:d=6', '-f', 'lavfi', '-i', 'sine=f=660:d=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', P('B.mov'));
ff('-f', 'lavfi', '-i', 'mandelbrot=s=640x360:r=25', '-t', '6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', P('C.mov'));
// The "finished video" the editor exported: A 1..4 s, then B 0..3 s (6 s total).
ff('-i', P('A.mov'), '-i', P('B.mov'), '-filter_complex', '[0:v]trim=1:4,setpts=PTS-STARTPTS[a];[1:v]trim=0:3,setpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=1[v]', '-map', '[v]', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', P('upload.mp4'));

const url = (f) => `file://localhost/${P(f).replace(/\\/g, '/')}`;
const XMEML = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="4"><sequence id="s1"><name>Cut v1</name><duration>150</duration><rate><timebase>25</timebase><ntsc>FALSE</ntsc></rate>
<media><video><format><samplecharacteristics><width>640</width><height>360</height></samplecharacteristics></format>
<track>
<clipitem id="ci1"><name>A.mov</name><start>0</start><end>75</end><in>25</in><out>100</out>
<file id="f1"><name>A.mov</name><pathurl>${url('A.mov')}</pathurl><rate><timebase>25</timebase><ntsc>FALSE</ntsc></rate><duration>150</duration></file></clipitem>
<clipitem id="ci2"><name>B.mov</name><start>75</start><end>150</end><in>0</in><out>75</out>
<file id="f2"><name>B.mov</name><pathurl>${url('B.mov')}</pathurl><rate><timebase>25</timebase><ntsc>FALSE</ntsc></rate><duration>150</duration></file></clipitem>
</track>
<track><generatoritem id="g1"><name>Lower third</name><start>25</start><end>50</end><in>0</in><out>25</out>
<effect><name>Text</name><effectid>Text</effectid><parameter><parameterid>str</parameterid><value>Hello &amp; welcome</value></parameter></effect></generatoritem></track>
</video>
<audio><track><clipitem id="ca1"><name>A.mov</name><start>0</start><end>75</end><in>25</in><out>100</out><file id="f1"/>
<filter><effect><name>Audio Levels</name><effectid>audiolevels</effectid><parameter><parameterid>level</parameterid><value>0.5</value></parameter></effect></filter></clipitem></track></audio>
</media></sequence></xmeml>`;
fs.writeFileSync(P('cut.xml'), XMEML);

const FCPXML = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.10"><resources>
<format id="r1" frameDuration="1/25s" width="640" height="360"/>
<asset id="r2" name="A" start="0s" duration="6s" hasVideo="1" hasAudio="1" format="r1"><media-rep kind="original-media" src="${url('A.mov')}"/></asset>
<asset id="r3" name="B" start="0s" duration="6s" hasVideo="1" hasAudio="1" format="r1"><media-rep kind="original-media" src="${url('B.mov')}"/></asset>
<effect id="r4" name="Basic Title" uid=".../Titles.localized/Basic Text.localized/Basic Title.localized/Basic Title.moti"/>
</resources><library><event name="E"><project name="Cut"><sequence format="r1" duration="6s"><spine>
<asset-clip ref="r2" offset="0s" name="A" start="1s" duration="3s"><title ref="r4" lane="1" offset="2s" name="T" start="0s" duration="1s"><text><text-style ref="ts1">Hello</text-style></text><text-style-def id="ts1"><text-style font="Helvetica" fontSize="63"/></text-style-def></title><adjust-volume amount="-6dB"/></asset-clip>
<asset-clip ref="r3" offset="3s" name="B" start="0s" duration="3s"/>
</spine></sequence></project></event></library></fcpxml>`;
fs.writeFileSync(P('cut.fcpxml'), FCPXML);

test('reads Premiere/Resolve XML', () => {
  const m = readTimeline(XMEML);
  assert.equal(m.format, 'xmeml'); assert.equal(m.fps, 25); assert.equal(m.duration, 6);
  const v1 = m.tracks.find((t) => t.id === 'V1').clips;
  assert.deepEqual(v1.map((c) => [c.fileName, c.start, c.dur, c.in]), [['A.mov', 0, 3, 1], ['B.mov', 3, 3, 0]]);
  assert.equal(m.tracks.find((t) => t.id === 'V2').clips[0].text, 'Hello & welcome');
  assert.equal(Math.round(m.tracks.find((t) => t.id === 'A1').clips[0].gainDb), -6);
  assert.equal(at(m, 1.5).video.type, 'title');
});

test('reads Final Cut FCPXML, connected title on the parent clock', () => {
  const m = readTimeline(FCPXML);
  assert.equal(m.format, 'fcpxml'); assert.equal(m.fps, 25);
  const v1 = m.tracks.find((t) => t.id === 'V1').clips;
  assert.deepEqual(v1.map((c) => [c.fileName, c.start, c.dur, c.in]), [['A', 0, 3, 1], ['B', 3, 3, 0]]);
  const title = m.tracks.find((t) => t.id === 'V2').clips[0];
  assert.equal(title.text, 'Hello'); assert.equal(title.start, 1); // offset 2s on A's clock, A starts at 1s
  assert.equal(m.tracks.find((t) => t.id === 'A1').clips[0].gainDb, -6);
});

test('edits write back into the creator\'s own file (xmeml)', () => {
  const m = readTimeline(XMEML);
  extend(m, 'c1', { tail: 1, mediaDur: 6 });
  assert.equal(m.duration, 7);
  setText(m, 'c3', 'New words');
  swap(m, 'c2', { file: P('C.mov'), mediaDur: 6 });
  const back = readTimeline(writeBack(m));
  const v1 = back.tracks.find((t) => t.id === 'V1').clips;
  assert.deepEqual(v1.map((c) => [c.fileName, c.start, c.dur, c.in]), [['A.mov', 0, 4, 1], ['C.mov', 4, 3, 0]]);
  assert.equal(back.tracks.find((t) => t.id === 'V2').clips[0].text, 'New words');
  assert.equal(back.tracks.find((t) => t.id === 'A1').clips[0].dur, 4, 'the clip\'s own sound is held too');
  assert.throws(() => extend(readTimeline(XMEML), 'c1', { head: 2 }), /NO_HANDLE|exists before/);
});

test('move and write back (fcpxml)', () => {
  const m = readTimeline(FCPXML);
  move(m, { from: 3, to: 6, at: 0 });
  const back = readTimeline(writeBack(m));
  const v1 = back.tracks.find((t) => t.id === 'V1').clips;
  assert.deepEqual(v1.map((c) => [c.fileName, c.start]), [['B', 0], ['A', 3]]);
  assert.equal(back.tracks.find((t) => t.id === 'V2').clips[0].start, 4, 'the title moved with its clip');
});

test('mix graph and validation', () => {
  assert.ok(validate({ duration: 10, voice: 'v', music: 'm', ops: [{ op: 'voice_cut', from: 1, to: 2 }] }).some((e) => /room tone/.test(e)));
  assert.deepEqual(speechSpans([[0, 1, 'a'], [1.2, 2, 'b'], [3, 4, 'c']]), [[0, 2], [3, 4]]);
  const b = buildMix({ duration: 10, voice: 'v.wav', music: 'm.wav', room_tone: 'r.wav', speech: [[1, 3]], ops: [{ op: 'duck', db: -8 }, { op: 'voice_cut', from: 5, to: 6 }, { op: 'music_swap', from: 2, to: 8, file: 'new.mp3' }] });
  assert.equal(b.inputs.length, 4);
  assert.ok(b.inputs.at(-1).loop);
  assert.match(b.graph, /\[mix\]$/);
});

test('shots and judging', () => {
  const m = readTimeline(XMEML);
  const s = shots(m);
  assert.equal(s.length, 4); // A, A + title, A, B
  const scores = [...Array(15).fill(2), ...Array(15).fill(40)];
  const j = judge(m, scores, { fps: 5 });
  assert.equal(j.pass, false); assert.deepEqual(j.lift, ['c2']);
  const a = Buffer.alloc(320 * 180, 100), b = Buffer.from(a); for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) b[y * 320 + x] = 200;
  assert.deepEqual(frameDiffs(a, b), [100], 'one changed tile is the frame\'s score');
});

test('end to end: read, check, edit, render, write, mix', () => {
  // check: the A/B shots rebuild and match; the title (not in the upload) fails its shot and is lifted
  const st = P('job.json');
  let r = cli('read', '--xml', P('cut.xml'), '--media', D, '--state', st);
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.missing.length, 0);
  r = cli('check', '--state', st, '--video', P('upload.mp4'), '--out', P('check.json'));
  assert.equal(r.ok, true, JSON.stringify(r));
  const byTop = Object.fromEntries(r.shots.map((s) => [s.ids.join('+'), s]));
  assert.equal(byTop.c1.pass, true, JSON.stringify(r.shots)); assert.equal(byTop.c2.pass, true, JSON.stringify(r.shots));
  assert.equal(byTop['c1+c3'].pass, false, 'the title is not in the upload');
  assert.deepEqual(r.lift.sort(), ['c1', 'c3']);
  // hold A one second longer, render the changed stretch with failed shots lifted, write the XML
  r = cli('edit', '--state', st, '--op', 'extend', '--clip', 'c1', '--tail', '1');
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.duration, 7);
  r = cli('render', '--state', st, '--from', '2', '--to', '5', '--out', P('section.mp4'), '--check', P('check.json'), '--video', P('upload.mp4'));
  assert.equal(r.ok, true, JSON.stringify(r));
  const dur = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', P('section.mp4')], { encoding: 'utf8' }).stdout);
  assert.ok(Math.abs(dur - 3) < 0.1, `section is ${dur}s`);
  r = cli('write', '--state', st, '--out', P('cut-v2.xml'));
  assert.equal(r.ok, true);
  assert.equal(readTimeline(fs.readFileSync(P('cut-v2.xml'), 'utf8')).duration, 7);
  // mix: stems from tones, swap the music and duck it, cut a word with room tone
  ff('-f', 'lavfi', '-i', 'sine=f=300:d=6', P('voice.wav'));
  ff('-f', 'lavfi', '-i', 'sine=f=800:d=6', '-af', 'volume=0.3', P('music.wav'));
  ff('-f', 'lavfi', '-i', 'anoisesrc=d=3:a=0.005', P('room.wav'));
  ff('-f', 'lavfi', '-i', 'sine=f=500:d=10', P('song.wav'));
  ff('-i', P('upload.mp4'), '-i', P('voice.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', P('version.mp4'));
  fs.writeFileSync(P('plan.json'), JSON.stringify({ voice: P('voice.wav'), music: P('music.wav'), room_tone: P('room.wav'), speech: [[0.5, 2.5], [3, 5]],
    ops: [{ op: 'music_swap', from: 1, to: 5, file: P('song.wav'), fade: 0.5 }, { op: 'duck', db: -8 }, { op: 'voice_cut', from: 2.6, to: 2.9 }, { op: 'voice_clean', strength: 'light' }] }));
  r = cli('mix', '--plan', P('plan.json'), '--video', P('version.mp4'), '--out', P('v2.mp4'));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(Math.abs(r.loudness.new.lufs - r.loudness.version.lufs) < 1, JSON.stringify(r.loudness));
});
