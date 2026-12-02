#!/usr/bin/env node
// Sends one file to Retti in parts (R2 multipart, post-prod Transfers' approach): the new version from upload_version,
// or a preview from upload_preview. Run again after any stop: it asks Retti which parts already arrived and sends only
// the rest. Prints one JSON object at the end ({ ok, upload_id, version_id? }).
//
//   node retti-upload.mjs <file> "<uploader link from upload_version>" [--parallel 4]
//
// The link carries its own signature (2 days); no key is needed or sent. Nothing but the file's bytes leaves this computer.
import fs from 'node:fs';

const [file, link, ...rest] = process.argv.slice(2);
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const fail = (code, error) => { out({ ok: false, code, error }); process.exit(1); };
if (!file || !link) fail('USAGE', 'node retti-upload.mjs <file> "<uploader link>" [--parallel 4]');
if (!fs.existsSync(file)) fail('NO_FILE', `${file} was not found`);
const pi = rest.indexOf('--parallel');
const PARALLEL = Math.max(1, Math.min(8, Number(pi >= 0 ? rest[pi + 1] : 4) || 4));
const u = new URL(link);
const at = (suffix) => `${u.origin}${u.pathname}${suffix}${u.search}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, suffix, body) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(at(suffix), { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) return j;
      if (r.status < 500 || i >= 4) fail(j.code || `HTTP_${r.status}`, j.error || `Retti answered ${r.status}`);
    } catch (e) { if (i >= 4) fail('NETWORK', e.message); }
    await sleep(1000 * 2 ** i);
  }
}

const size = fs.statSync(file).size;
const st = await api('GET', '');
const up = st.upload;
if (up.status === 'ready' || up.status === 'moved') { out({ ok: true, upload_id: up.id, already: true, ...(up.meta && up.meta.result_version_id ? { version_id: up.meta.result_version_id } : {}) }); process.exit(0); }
if (up.status !== 'uploading') fail('UPLOAD_CLOSED', `This upload is ${up.status}. Start it again.`);
if (up.size_bytes !== size) fail('SIZE_MISMATCH', `The file is ${size} bytes but the upload was started for ${up.size_bytes}. Start the upload again for this file.`);
const part = up.part_bytes;
const count = Math.max(1, Math.ceil(size / part));
const done = new Set((st.resume && st.resume.parts_done) || []);
const etags = new Map();
const todo = [];
for (let n = 1; n <= count; n++) if (!done.has(n)) todo.push(n);
let sent = done.size;
const fd = fs.openSync(file, 'r');

async function putPart(n, url) {
  const start = (n - 1) * part, len = Math.min(part, size - start);
  const buf = Buffer.alloc(len);
  fs.readSync(fd, buf, 0, len, start);
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { method: 'PUT', body: buf });
      if (r.ok) { etags.set(n, (r.headers.get('etag') || '').replace(/"/g, '')); sent++; process.stderr.write(`\rsent ${sent}/${count} parts (${Math.floor((sent / count) * 100)}%)`); return; }
      if (r.status === 403 && i >= 1) return 'expired';
    } catch (_) { /* retried below */ }
    if (i >= 5) fail('PART_FAILED', `part ${n} would not send after 6 tries; run the same command again to carry on`);
    await sleep(1000 * 2 ** i);
  }
}

while (todo.length) {
  const batch = todo.splice(0, 50);
  const { parts } = await api('POST', '/parts', { parts: batch });
  const queue = [...parts];
  const expired = [];
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let p = queue.shift(); p; p = queue.shift()) if ((await putPart(p.part, p.url)) === 'expired') expired.push(p.part);
  }));
  todo.unshift(...expired);
}
fs.closeSync(fd);
process.stderr.write('\n');
const fin = await api('POST', '/complete', { parts: [...etags].map(([n, etag]) => ({ part: n, etag })) });
out({ ok: true, upload_id: fin.upload.id, ...(fin.version ? { version_id: fin.version.id, version_number: fin.version.number } : {}) });
