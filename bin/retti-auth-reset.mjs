#!/usr/bin/env node
// Clears a stale "needs sign-in" mark on Retti's own connection (3 Dec 2026). Claude Code remembers a server that asked
// for a sign-in in mcp-needs-auth-cache.json and skips it for a while. When the plugin is installed before the creator's
// key exists (~/.claude/retti.key, left by "Connect your Claude" on retti.ai), Retti's first answer is "sign in", so the
// connection stayed marked "needs-auth" even after the key arrived. With a key on disk, this removes ONLY Retti's entry,
// nothing else in the file, and says nothing unless it did something. RETTI_CONFIG_DIR / CLAUDE_CONFIG_DIR move the
// folder (tests).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = process.env.RETTI_CONFIG_DIR || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const ENTRY = 'plugin:retti:retti';
try {
  const key = fs.readFileSync(path.join(dir, 'retti.key'), 'utf8').trim();
  if (!/^rti_live_[A-Za-z0-9_]+$/.test(key)) process.exit(0);
  const file = path.join(dir, 'mcp-needs-auth-cache.json');
  if (!fs.existsSync(file)) process.exit(0);
  const cache = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!cache || typeof cache !== 'object' || !(ENTRY in cache)) process.exit(0);
  delete cache[ENTRY];
  const tmp = `${file}.retti-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(cache));
  fs.renameSync(tmp, file);
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: 'Retti: your key is saved, so the old "needs sign-in" mark on the Retti connection was cleared. If the Retti tools are missing in this session, restart Claude Code once and run /retti:finish again.' } }) + '\n');
} catch (e) {
  if (e && e.code !== 'ENOENT') process.stderr.write(`retti: could not check the sign-in mark (${e.message})\n`);
}
