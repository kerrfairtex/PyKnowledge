#!/usr/bin/env node
/**
 * scripts/build-dist.mjs
 *
 * Copies ONLY the files the live site needs into dist/, so hosts publish
 * dist/ instead of the whole repo (no server source, tests, docs, answer keys,
 * backups or audit scripts on the public site).
 *
 * Then verifies dist/ is complete:
 *  - every service-worker STATIC_ASSETS entry exists
 *  - every local src/href in the shipped HTML resolves
 *  - every relative/absolute ES import in the shipped JS resolves
 *
 * Usage: node scripts/build-dist.mjs   (run via `npm run build`)
 * Exits non-zero if anything required is missing.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');

// What the site is made of. Anything not listed here is never published.
const DIRS = ['app', 'core', 'ui', 'utils', 'lib', 'storage', 'content', 'user-guidelines'];
const FILES = [
  'index.html', 'privacy.html', 'nova-chatbox.html',
  'manifest.json', 'robots.txt', 'service-worker.js', 'api-config.js',
  'index.css', 'progress-bar.js', '404.html', 'sitemap.xml', 'favicon.ico'
];
// Never ship these even if they sit inside a published folder.
const SKIP = (name) => /\.(bak|orig|tmp|log|md)$/i.test(name) || /\.test\.[cm]?js$/.test(name) ||
  name === '.DS_Store' || name.startsWith('.');

const toPosix = (p) => p.split(sep).join('/');

// ---- copy -------------------------------------------------------------------
rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

const missingSources = [];
for (const f of FILES) {
  const src = join(ROOT, f);
  if (!existsSync(src)) { missingSources.push(f); continue; }
  cpSync(src, join(DIST, f));
}
for (const d of DIRS) {
  const src = join(ROOT, d);
  if (!existsSync(src)) { missingSources.push(d + '/'); continue; }
  cpSync(src, join(DIST, d), {
    recursive: true,
    filter: (p) => !SKIP(p.split(sep).pop())
  });
}

// ---- verify -----------------------------------------------------------------
const problems = missingSources.map((f) => `source missing: ${f}`);
const has = (webPath) => {
  const clean = webPath.split(/[?#]/)[0].replace(/^\/+/, '');
  if (clean === '') return existsSync(join(DIST, 'index.html'));
  const p = join(DIST, clean);
  if (!existsSync(p)) return false;
  return statSync(p).isDirectory() ? existsSync(join(p, 'index.html')) : true;
};

// 1. Service-worker precache list.
const sw = readFileSync(join(DIST, 'service-worker.js'), 'utf8');
const block = sw.match(/STATIC_ASSETS\s*=\s*\[([\s\S]*?)\]/);
if (!block) problems.push('service-worker.js: STATIC_ASSETS not found');
const precache = block ? [...block[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]) : [];
for (const a of precache) if (!has(a)) problems.push(`precache entry missing from dist: ${a}`);

// 2 + 3. Walk shipped HTML/JS for local references.
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const isLocal = (u) => u && !/^(?:[a-z]+:|\/\/|#|data:|mailto:|tel:|javascript:|\$\{|\{)/i.test(u);
const all = walk(DIST);
for (const file of all) {
  const ext = extname(file);
  if (ext !== '.html' && ext !== '.js' && ext !== '.mjs') continue;
  if (/\.min\.js$|skulpt-stdlib\.js$/.test(file)) continue; // vendored bundles
  const text = readFileSync(file, 'utf8');
  const refs = [];
  if (ext === '.html') {
    for (const m of text.matchAll(/\s(?:src|href)=["']([^"']+)["']/g)) refs.push(m[1]);
  } else {
    for (const m of text.matchAll(/(?:^|\n)\s*(?:import|export)\s[^'"\n;]*?from\s*['"]([^'"]+)['"]/g)) refs.push(m[1]);
    for (const m of text.matchAll(/(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g)) refs.push(m[1]);
    for (const m of text.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) refs.push(m[1]);
  }
  const relFile = toPosix(relative(DIST, file));
  for (const ref of refs) {
    if (!isLocal(ref)) continue;
    const target = ref.startsWith('/')
      ? ref
      : toPosix(relative(DIST, join(dirname(file), ref.split(/[?#]/)[0])));
    if (target.startsWith('..')) { problems.push(`${relFile}: reference escapes dist: ${ref}`); continue; }
    if (!has(target)) problems.push(`${relFile}: missing ${ref}`);
  }
}

// 4. Security headers must be identical on every host we can deploy to.
function hostHeaders() {
  const out = {};
  const vercel = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'));
  const vAll = (vercel.headers || []).find((h) => h.source === '/(.*)');
  out['vercel.json'] = Object.fromEntries((vAll ? vAll.headers : []).map((h) => [h.key, h.value]));
  const toml = readFileSync(join(ROOT, 'netlify.toml'), 'utf8');
  const nBlock = toml.match(/for = "\/\*"\s*\n\s*\[headers\.values\]\n((?:\s+[\w-]+ = "[^"]*"\n)+)/);
  out['netlify.toml'] = Object.fromEntries(nBlock
    ? [...nBlock[1].matchAll(/([\w-]+) = "([^"]*)"/g)].map((m) => [m[1], m[2]]) : []);
  const yaml = readFileSync(join(ROOT, 'render.yaml'), 'utf8');
  out['render.yaml'] = Object.fromEntries(
    [...yaml.matchAll(/- path: \/\*\n\s+name: ([\w-]+)\n\s+value: "([^"]*)"/g)].map((m) => [m[1], m[2]]));
  return out;
}
const hdrs = hostHeaders();
const ref = JSON.stringify(hdrs['vercel.json']);
if (!hdrs['vercel.json']['Content-Security-Policy']) problems.push('vercel.json: no Content-Security-Policy on /(.*)');
for (const [f, h] of Object.entries(hdrs)) {
  if (JSON.stringify(h) !== ref) problems.push(`${f}: security headers differ from vercel.json`);
}

if (problems.length) {
  console.error(`FAIL: dist/ is incomplete (${problems.length} problem(s)):`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log(`dist/ built: ${all.length} files, ${precache.length} precache entries verified.`);
