// A small XML reader and writer for timeline files (FCP7 XML "xmeml" from Premiere and Resolve, FCPXML from Final Cut).
// No dependencies: the plugin runs on the creator's computer with only Node and ffmpeg. Handles elements, attributes,
// text, CDATA, comments, the XML declaration and DOCTYPE, and the five named entities plus numeric ones. Not a validator.

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const decode = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
  return ENT[e] ?? m;
});
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** text → { name: '#root', attrs: {}, children: [...] }; an element is { name, attrs, children, text }. */
export function parseXml(text) {
  const root = { name: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  const src = String(text).replace(/^﻿/, '');
  let i = 0;
  const top = () => stack[stack.length - 1];
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt < 0) { top().text += decode(src.slice(i)); break; }
    if (lt > i) top().text += decode(src.slice(i, lt));
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt); i = e < 0 ? src.length : e + 3; continue; }
    if (src.startsWith('<![CDATA[', lt)) { const e = src.indexOf(']]>', lt); top().text += src.slice(lt + 9, e < 0 ? src.length : e); i = e < 0 ? src.length : e + 3; continue; }
    if (src.startsWith('<?', lt)) { const e = src.indexOf('?>', lt); i = e < 0 ? src.length : e + 2; continue; }
    if (src.startsWith('<!', lt)) {
      // DOCTYPE, possibly with an internal subset in [...]
      let j = lt + 2, depth = 0;
      for (; j < src.length; j++) { const c = src[j]; if (c === '[') depth++; else if (c === ']') depth--; else if (c === '>' && depth <= 0) break; }
      i = j + 1; continue;
    }
    const gt = findTagEnd(src, lt);
    if (gt < 0) throw new Error(`XML: unclosed tag at ${lt}`);
    const raw = src.slice(lt + 1, gt);
    if (raw[0] === '/') {
      const name = raw.slice(1).trim();
      while (stack.length > 1 && top().name !== name) stack.pop(); // forgive a missing close
      if (stack.length > 1) stack.pop();
    } else {
      const self = raw.endsWith('/');
      const body = self ? raw.slice(0, -1) : raw;
      const m = /^([^\s/>]+)/.exec(body);
      if (!m) throw new Error(`XML: bad tag at ${lt}`);
      const el = { name: m[1], attrs: {}, children: [], text: '' };
      if (root.prolog === undefined) root.prolog = src.slice(0, lt).trim();
      const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
      let a;
      while ((a = re.exec(body.slice(m[1].length)))) el.attrs[a[1]] = decode(a[3] ?? a[4]);
      top().children.push(el);
      if (!self) stack.push(el);
    }
    i = gt + 1;
  }
  return root;
}

function findTagEnd(src, from) {
  let q = null;
  for (let j = from + 1; j < src.length; j++) {
    const c = src[j];
    if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '>') return j;
  }
  return -1;
}

/** The tree back to text: the original prolog (declaration, DOCTYPE), two-space indents. Attribute order is kept. */
export function writeXml(root) {
  const out = [];
  if (root.prolog) out.push(root.prolog);
  const w = (e, pad) => {
    const at = Object.entries(e.attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
    const t = e.text.trim();
    if (!e.children.length && !t) { out.push(`${pad}<${e.name}${at}/>`); return; }
    if (!e.children.length) { out.push(`${pad}<${e.name}${at}>${esc(t)}</${e.name}>`); return; }
    out.push(`${pad}<${e.name}${at}>${t ? esc(t) : ''}`);
    for (const c of e.children) w(c, `${pad}  `);
    out.push(`${pad}</${e.name}>`);
  };
  for (const c of root.children) w(c, '');
  return `${out.join('\n')}\n`;
}

/** A new element: el('file', { id: 'f9' }, [el('name', {}, [], 'a.mov')]). */
export const el = (name, attrs = {}, children = [], text = '') => ({ name, attrs, children, text: String(text) });

// Helpers for walking.
export const kids = (el, name) => (el?.children || []).filter((c) => !name || c.name === name);
export const kid = (el, name) => (el?.children || []).find((c) => c.name === name) || null;
export const txt = (el, name) => { const k = name ? kid(el, name) : el; return k ? k.text.trim() : ''; };
export function* walk(el) { for (const c of el?.children || []) { yield c; yield* walk(c); } }
export const find = (el, name) => { for (const c of walk(el)) if (c.name === name) return c; return null; };
export const findAll = (el, name) => [...walk(el)].filter((c) => c.name === name);
