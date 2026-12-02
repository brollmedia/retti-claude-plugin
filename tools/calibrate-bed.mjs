// Calibrates retti-check.mjs bed (3 Dec 2026) on real material: the true music bed, the Demucs split of it, and the
// split with a dropout cut into each edit (the failure the check exists for: -17 dB, the measured T1 bed loss, and full
// silence). It must pass the first two and fail the last two.
//
//   node tools/calibrate-bed.mjs --truth <true music> --stem <split music> [--windows 20] [--lengths 3,6]
//
// Each case is cut to [from - 10, to + 10] first (small files, quick), so times are shifted accordingly.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const CHECK = path.join(here, '..', 'bin', 'retti-check.mjs');
const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const truth = flag('truth'), stem = flag('stem');
if (!truth || !stem) { console.error('--truth <file> --stem <file> are required'); process.exit(2); }
const N = Number(flag('windows', 20)), lengths = String(flag('lengths', '3,6')).split(',').map(Number);
const dur = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', stem], { encoding: 'utf8' }).stdout) || 600;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bedcal-'));
const PAD = 10;

function cut(file, from, to, holeGain) {
  const out = path.join(tmp, `c-${Math.random().toString(36).slice(2)}.wav`);
  const af = holeGain == null ? 'anull' : `volume=enable='between(t,${PAD},${PAD + (to - from)})':volume=${holeGain}`;
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(from - PAD), '-t', String(to - from + 2 * PAD), '-i', file, '-ac', '1', '-af', af, out]);
  return out;
}
function check(file) {
  const r = spawnSync('node', [CHECK, 'bed', '--bed', file, '--from', String(PAD), '--to', String(PAD + current)], { encoding: 'utf8' });
  try { return JSON.parse(r.stdout); } catch (_) { return { ok: false, error: r.stderr }; }
}
let current = 3;
const cases = { truth: [], stem: [], dropout_17dB: [], silent: [] };
for (const len of lengths) {
  current = len;
  for (let i = 0; i < N; i++) {
    const from = 20 + ((dur - 60) * (i + 0.5)) / N, to = from + len;
    for (const [name, file, gain] of [['truth', truth, null], ['stem', stem, null], ['dropout_17dB', stem, 0.14], ['silent', stem, 0]]) {
      const c = cut(file, from, to, gain);
      const r = check(c);
      fs.rmSync(c, { force: true });
      cases[name].push({ from: Math.round(from * 10) / 10, len, pass: r.pass, change_db: r.numbers && r.numbers.change_db, rise_db: r.numbers && r.numbers.rise_db, gap_s: r.numbers && r.numbers.longest_gap_s });
    }
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
const summary = Object.fromEntries(Object.entries(cases).map(([k, v]) => [k, { pass: v.filter((x) => x.pass).length, of: v.length, worst_change_db: Math.min(...v.map((x) => x.change_db ?? 0)), worst_rise_db: Math.max(...v.map((x) => x.rise_db ?? -99)) }]));
console.log(JSON.stringify({ summary, cases }, null, 1));
