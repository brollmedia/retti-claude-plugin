// node --test test/plugin.test.mjs   (no network, no ffmpeg)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8')).version;

test('the skill reports the plugin version it ships in', () => {
  const skill = fs.readFileSync(path.join(ROOT, 'skills', 'finish', 'SKILL.md'), 'utf8');
  const sent = [...skill.matchAll(/plugin: "([\d.]+)"/g)].map((m) => m[1]);
  assert.ok(sent.length > 0);
  for (const v of sent) assert.equal(v, version);
});

test('the skill never asks for a fixed loudness target', () => {
  const all = ['SKILL.md', 'references/editing.md', 'references/rerecord.md'].map((f) => fs.readFileSync(path.join(ROOT, 'skills', 'finish', f), 'utf8')).join('\n');
  assert.doesNotMatch(all, /-1[34](\.\d)? (to|LUFS)/);
});

const reset = (dir) => spawnSync(process.execPath, [path.join(ROOT, 'bin', 'retti-auth-reset.mjs')], { encoding: 'utf8', env: { ...process.env, RETTI_CONFIG_DIR: dir } });

test('with a key saved, only Retti\'s needs-sign-in mark is cleared', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'retti-auth-'));
  fs.writeFileSync(path.join(d, 'retti.key'), 'rti_live_test123\n');
  fs.writeFileSync(path.join(d, 'mcp-needs-auth-cache.json'), JSON.stringify({ 'plugin:retti:retti': { timestamp: 1 }, 'plugin:other:other': { timestamp: 2 } }));
  const r = reset(d);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d, 'mcp-needs-auth-cache.json'), 'utf8')), { 'plugin:other:other': { timestamp: 2 } });
  assert.match(r.stdout, /cleared/);
  assert.equal(reset(d).stdout, ''); // nothing to do the second time
});

test('without a key, or with no mark, it changes nothing and says nothing', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'retti-auth-'));
  const cache = JSON.stringify({ 'plugin:retti:retti': { timestamp: 1 } });
  fs.writeFileSync(path.join(d, 'mcp-needs-auth-cache.json'), cache);
  assert.equal(reset(d).stdout, '');
  assert.equal(fs.readFileSync(path.join(d, 'mcp-needs-auth-cache.json'), 'utf8'), cache);
  fs.writeFileSync(path.join(d, 'retti.key'), 'not a key');
  assert.equal(reset(d).stdout, '');
  assert.equal(fs.readFileSync(path.join(d, 'mcp-needs-auth-cache.json'), 'utf8'), cache);
  const e = fs.mkdtempSync(path.join(os.tmpdir(), 'retti-auth-'));
  fs.writeFileSync(path.join(e, 'retti.key'), 'rti_live_x');
  assert.equal(reset(e).status, 0);
});

test('the write and improve skills name only tools Retti serves, and never claim the check passed', () => {
  const w = fs.readFileSync(path.join(ROOT, 'skills', 'write', 'SKILL.md'), 'utf8');
  const i = fs.readFileSync(path.join(ROOT, 'skills', 'improve', 'SKILL.md'), 'utf8');
  assert.match(w, /^name: write$/m);
  for (const tool of ['quality_check', 'hook_check', 'outline_check']) assert.match(w, new RegExp(`allowed-tools:.*mcp__plugin_retti_retti__${tool}`));
  assert.match(i, /^name: improve$/m);
  for (const tool of ['auto_improve', 'retention_progress']) assert.match(i, new RegExp(`allowed-tools:.*mcp__plugin_retti_retti__${tool}`));
  assert.doesNotMatch(w + i, /measured_effects/);
});

test('the connection header sends a key with a dash in it (keys are base64url; about half have one)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'retti-key-'));
  const run = (key) => {
    fs.writeFileSync(path.join(dir, 'retti.key'), key + '\n');
    const r = spawnSync('sh', [path.join(ROOT, 'bin', 'retti-headers.sh')], { env: { ...process.env, RETTI_KEY: '', RETTI_CONFIG_DIR: dir, CLAUDE_PLUGIN_ROOT: ROOT }, encoding: 'utf8' });
    return JSON.parse(r.stdout);
  };
  assert.equal(run('rti_live_ab-cd_EF123456789012345678901234567890').Authorization, 'Bearer rti_live_ab-cd_EF123456789012345678901234567890');
  assert.equal(run('rti_live_abc"; echo x').Authorization, undefined);
  fs.rmSync(dir, { recursive: true, force: true });
});
