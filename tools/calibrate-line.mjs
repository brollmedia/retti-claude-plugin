// Calibrates retti-check.mjs line (3 Dec 2026). Two kinds of input:
//   --voice <untouched voice track>   lines cut at many positions of real speech: every one should pass (nothing changed)
//   --case <label>=<file>@<from>-<to>:<pass|fail>   a voice track with a new line in it, and what the check should say
//
//   node tools/calibrate-line.mjs --voice vo.wav [--windows 40] [--lengths 3,5.2] \
//     --case matched=new-matched.wav@57.392-62.594:pass --case raw=new-raw.wav@57.392-62.594:fail
//
// The 3 Dec calibration: the auto-edit feasibility test's voice (a 103 s VO with line 4 replaced), its home take raw
// (-17 LU), matched (-0.2 LU), and the matched take pushed -6/-3/+3/+6 LU; plus 80 lines of a 14-minute untouched VO.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CHECK = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'retti-check.mjs');
const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const all = (k) => args.flatMap((a, i) => (a === `--${k}` ? [args[i + 1]] : []));
const run = (file, from, to) => { const r = spawnSync('node', [CHECK, 'line', '--voice', file, '--from', String(from), '--to', String(to)], { encoding: 'utf8' }); try { return JSON.parse(r.stdout); } catch (_) { return { ok: false, error: r.stderr }; } };

const out = { untouched: null, cases: [] };
const voice = flag('voice');
if (voice) {
  const N = Number(flag('windows', 40)), lengths = String(flag('lengths', '3,5.2')).split(',').map(Number);
  const dur = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', voice], { encoding: 'utf8' }).stdout);
  const rows = [];
  for (const len of lengths) for (let i = 0; i < N; i++) {
    const from = 20 + ((dur - 50) * (i + 0.5)) / N;
    const r = run(voice, from, from + len);
    rows.push({ from: Math.round(from * 10) / 10, len, pass: r.pass, vs_quieter_lu: r.numbers && r.numbers.vs_quieter_lu, vs_louder_lu: r.numbers && r.numbers.vs_louder_lu, tolerance_lu: r.numbers && r.numbers.tolerance_lu });
  }
  const byLen = Object.fromEntries(lengths.map((l) => [l, `${rows.filter((x) => x.len === l && x.pass).length}/${rows.filter((x) => x.len === l).length}`]));
  out.untouched = { pass: rows.filter((x) => x.pass).length, of: rows.length, by_length_s: byLen, failures: rows.filter((x) => !x.pass) };
}
for (const c of all('case')) {
  const m = /^([^=]+)=(.+)@([\d.]+)-([\d.]+):(pass|fail)$/.exec(c);
  if (!m) { console.error(`bad --case ${c}`); process.exit(2); }
  const r = run(m[2], +m[3], +m[4]);
  out.cases.push({ case: m[1], expect: m[5], got: r.pass ? 'pass' : 'fail', ok: (r.pass ? 'pass' : 'fail') === m[5], numbers: r.numbers || null });
}
console.log(JSON.stringify(out, null, 1));
if (out.cases.some((c) => !c.ok)) process.exitCode = 1;
