// Vendors post-prod's cut engine and its checks into the Retti plugin (2 Dec 2026), so the engine has ONE source of
// truth: cutroom's server/ files. Retti never edits them here; change them in cutroom, then run this.
//
//   node tools/build-engine.mjs           copy them (from CUTROOM_REF, default release-1201) into bin/footage/
//   node tools/build-engine.mjs --check   exit 1 when bin/footage/ differs from what a build would write (CI / pre-commit)
//
// CUTROOM_DIR (default ../../cutroom beside retti-v3-build) and CUTROOM_REF pick the source. Files are read with
// `git show <ref>:<path>`, so the cutroom checkout's own branch does not matter. The files import nothing but node:*
// and each other (post-prod's tools/build-plugin-footage.js says the same of its copies).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const CUTROOM = process.env.CUTROOM_DIR || path.resolve(root, '..', '..', 'cutroom');
const REF = process.env.CUTROOM_REF || 'release-1201';
const check = process.argv.includes('--check');

const ENGINE = ['footage-core.js', 'footage-run.js', 'footage-fx.js', 'harness.js', 'harness-check.js', 'harness-sound.js', 'harness-mix.js', 'harness-hf.js'];
const git = (...args) => execFileSync('git', ['-C', CUTROOM, ...args], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });

let commit;
try { commit = git('rev-parse', `${REF}^{commit}`).trim(); }
catch (e) { console.error(`Cannot read ${REF} in ${CUTROOM}: ${e.message.split('\n')[0]}`); process.exit(2); }

const want = new Map();
const blobs = {};
for (const f of ENGINE) {
  const p = `server/${f}`;
  blobs[p] = git('rev-parse', `${commit}:${p}`).trim();
  want.set(path.join('bin', 'footage', f), `// COPY of post-prod's ${p} (cutroom ${REF} ${commit.slice(0, 8)}), made by retti-plugin/tools/build-engine.mjs. Change the original in cutroom, then run that.\n${git('show', `${commit}:${p}`)}`);
}
// The command line around the engine is post-prod's plugin's own (cut-footage.mjs): vendored as is.
const cli = 'integrations/claude-code-plugin/bin/cut-footage.mjs';
blobs[cli] = git('rev-parse', `${commit}:${cli}`).trim();
const cliSrc = git('show', `${commit}:${cli}`);
want.set(path.join('bin', 'cut-footage.mjs'), cliSrc.replace(/^(#![^\n]*\n)?/, (m) => `${m}// COPY of post-prod's ${cli} (cutroom ${REF} ${commit.slice(0, 8)}), made by retti-plugin/tools/build-engine.mjs.\n`));
want.set(path.join('bin', 'footage', 'package.json'), '{ "type": "module" }\n');
want.set(path.join('bin', 'footage', 'SOURCE.json'), `${JSON.stringify({ repo: 'cutroom', ref: REF, commit, files: blobs }, null, 2)}\n`);

let diffs = 0;
for (const [rel, text] of want) {
  const abs = path.join(root, rel);
  const have = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
  if (have === text) continue;
  diffs++;
  if (check) { console.error(`differs: ${rel}`); continue; }
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text);
  console.log(`copied ${rel}`);
}
if (check) {
  if (diffs) { console.error(`${diffs} file(s) differ from cutroom ${REF} ${commit.slice(0, 8)}: run node tools/build-engine.mjs`); process.exit(1); }
  console.log(`engine matches cutroom ${REF} ${commit.slice(0, 8)}`);
} else console.log(diffs ? `${diffs} file(s) written from cutroom ${REF} ${commit.slice(0, 8)}` : `already matches cutroom ${REF} ${commit.slice(0, 8)}`);
