// Live checks of the production deploy of 28 Nov 2026 (read-only, no account). Not part of the project.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
const base = 'https://linktocard.com', dist = process.argv[2]
let failures = 0
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? `  [${extra}]` : ''}`) }
const req = async (path, init = {}) => { const r = await fetch(base + path, { redirect: 'manual', ...init }); const b = Buffer.from(await r.arrayBuffer()); return { r, b, t: b.toString() } }
// 1. every built page is served byte for byte with 200
const files = []; const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (n.endsWith('.html') && !p.includes('/assets/')) files.push(p) } }; walk(dist)
const differ = []; let same = 0
for (const f of files) { const rel = relative(dist, f); if (rel === '404.html') continue; const path = rel === 'index.html' ? '/' : rel.endsWith('/index.html') ? `/${rel.slice(0, -10)}` : `/${rel.slice(0, -5)}`; const x = await req(path); if (x.r.status === 200 && x.b.equals(readFileSync(f))) same++; else differ.push(`${path}:${x.r.status}`) }
check(`all ${files.length - 1} built pages answer 200 and match the build byte for byte`, differ.length === 0, differ.join(' ') || `${same} identical`)
const nf = await req(`/no-such-page-${Date.now().toString(36)}`); check('an unknown path answers 404 with the built 404 page', nf.r.status === 404 && nf.b.equals(readFileSync(join(dist, '404.html'))), String(nf.r.status))
// 2. assets of the new homepage
for (const a of ['/assets/js/tool-finder.js', '/assets/css/site.css', '/assets/js/site.js']) { const x = await req(a); check(`${a} 200 and matches the build`, x.r.status === 200 && x.b.equals(readFileSync(join(dist, a))), String(x.r.status)) }
// 3. switched-off tools: pages 404, APIs 503
for (const p of ['/tools/og-image-generator', '/tools/bulk-blog-covers', '/tools/ai-qr-code-art', '/docs/ai-images', '/tools/chart-maker', '/tools/pie-chart-maker', '/tools/bar-graph-maker', '/tools/line-graph-maker', '/docs/charts', '/tools/html-to-pdf', '/docs/bulk', '/docs/integrations']) { const x = await req(p); check(`${p} 404`, x.r.status === 404, String(x.r.status)) }
for (const [m, p, body] of [['POST', '/api/tools/ai/cover-preview', '{}'], ['POST', '/api/tools/ai/qr-preview', '{}'], ['POST', '/v1/ai/covers', '{}'], ['POST', '/api/tools/chart', '{}'], ['POST', '/v1/charts', '{}'], ['GET', '/v1/ai/cover/s_x.png?preset=aip_x&title=x&sig=' + '0'.repeat(64), null]]) {
  const x = await req(p, { method: m, headers: { 'content-type': 'application/json', origin: base }, ...(body ? { body } : {}) }); let code = ''; try { code = JSON.parse(x.t).error.code } catch {}
  check(`${m} ${p} 503 not_configured`, x.r.status === 503 && code === 'not_configured', `${x.r.status} ${code}`)
}
{ const x = await req(`/i/ai/${'b'.repeat(64)}.png`); check('/i/ai/<well-formed id>.png 404 (no AI tables in production)', x.r.status === 404, String(x.r.status)) }
// 4. config: checkout and paid tools off
{ const c = JSON.parse((await req('/api/config')).t); check('/api/config: paddle null (checkout off)', c.paddle === null, JSON.stringify(c.paddle)); check('/api/config: pdf_enabled false', c.pdf_enabled === false); check('/api/config: ai.enabled false', c.ai && c.ai.enabled === false, JSON.stringify(c.ai)); console.log('     config keys:', Object.keys(c).join(', ')) }
// 5. webhook unchanged
{ const x = await req('/webhooks/paddle', { method: 'POST', body: '' }); check('POST /webhooks/paddle (empty, not from Paddle) 403', x.r.status === 403, `${x.r.status} ${x.t.slice(0, 60)}`) }
// 6. Terms date and top-up sentence
{ const t = (await req('/terms')).t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); check('terms: Last updated 28 November 2026', t.includes('Last updated: 28 November 2026')); check('terms: top-up on every plan, Free included', t.includes('available on every plan, Free included')) }
console.log(failures === 0 ? '\nproduction checks: OK' : `\nproduction checks: ${failures} FAILED`)
