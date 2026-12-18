// The cache fix on production: every stylesheet/script link of every page is versioned with the served file's hash.
import { createHash } from 'node:crypto'
import { readdirSync, statSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
const base = 'https://linktocard.com', dist = process.argv[2]
let fail = 0; const check = (n, ok, x = '') => { if (!ok) fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${x ? `  [${x}]` : ''}`) }
const pages = []; const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) { if (!p.includes('/assets')) walk(p) } else if (n.endsWith('.html')) pages.push(relative(dist, p)) } }; walk(dist)
const urls = new Set(); let unversioned = []
for (const rel of pages) { if (rel === '404.html') continue; const path = rel === 'index.html' ? '/' : `/${rel.slice(0, -5)}`
  const html = await (await fetch(base + path)).text()
  for (const tag of html.match(/<(?:link rel="stylesheet"|script type="module")[^>]*>/g) ?? []) { const u = /(?:href|src)="([^"]+)"/.exec(tag)?.[1] ?? ''; if (!u.startsWith('/assets/')) continue; if (/\?v=[0-9a-f]{10}$/.test(u)) urls.add(u); else unversioned.push(`${path}: ${u}`) } }
check('every stylesheet and module script link on every live page carries ?v=', unversioned.length === 0, unversioned.slice(0, 3).join(' | ') || `${urls.size} distinct versioned URLs`)
let mismatched = []
for (const u of urls) { const r = await fetch(base + u); const body = Buffer.from(await r.arrayBuffer()); const hash = createHash('sha256').update(body).digest('hex').slice(0, 10)
  if (r.status !== 200 || hash !== u.split('?v=')[1] || r.headers.get('cache-control') !== 'public, max-age=0, must-revalidate') mismatched.push(`${u} ${r.status} ${hash} ${r.headers.get('cache-control')}`) }
check('each versioned file is served with 200, its hash equals its version, and Cache-Control is max-age=0, must-revalidate', mismatched.length === 0, mismatched.join(' | ') || `${urls.size} files`)
const css = [...urls].find((u) => u.startsWith('/assets/css/site.css')); const first = await fetch(base + css); const etag = first.headers.get('etag')
const again = await fetch(base + css, { headers: { 'if-none-match': etag } }); check('site.css revalidates: 304 Not Modified for the same ETag', again.status === 304, `${again.status} etag ${etag}`)
for (const [p, want] of [['/assets/js/checkout.js', 'public, max-age=0, must-revalidate'], ['/assets/js/api.js', 'public, max-age=0, must-revalidate'], ['/assets/img/favicon.svg', 'public, max-age=3600'], ['/assets/fonts/inter-latin-400-normal.woff2', 'public, max-age=3600'], ['/', 'public, max-age=0, must-revalidate']]) {
  const r = await fetch(base + p); check(`${p} Cache-Control: ${want}`, r.headers.get('cache-control') === want, r.headers.get('cache-control')) }
console.log(fail === 0 ? '\ncache fix on production: OK' : `\ncache fix on production: ${fail} FAILED`)
