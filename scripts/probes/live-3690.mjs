// LIVE-3690: /build/governance and /build/governance/coo exist as link-only partner pages with the COO PDF.
// Consequence measured: both routes render LINK_ONLY_ROBOTS, are listed on the /build index and in
// PRIVATE_PAGES (so the reader tracker accepts them), the PDF ships with an X-Robots-Tag noindex header,
// "Talk to us" goes to hello@frequencylocal.com, and the unnamed Roadmap is held back (owner 2026-12-13).
import { readFileSync, existsSync, readdirSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const gov = read('app/(brief)/build/governance/page.tsx')
const coo = read('app/(brief)/build/governance/coo/page.tsx')
const govHtml = read('app/(brief)/build/governance/governance-html.ts')
const cooHtml = read('app/(brief)/build/governance/coo/coo-html.ts')
for (const [name, src] of [['governance', gov], ['coo', coo]]) if (!/robots:\s*LINK_ONLY_ROBOTS/.test(src)) fail.push(`${name} page is not LINK_ONLY_ROBOTS`)
const events = read('lib/how/brief-events.ts')
// The /build index lists its cards from build-pages.ts until the gated library (LIVE-3691) seeds them
// in supabase/migrations as build_items rows; either source counts.
const seed = readdirSync('supabase/migrations').filter((f) => f.endsWith('_build_library.sql')).map((f) => readFileSync(`supabase/migrations/${f}`, 'utf8')).join('\n')
const index = (existsSync('app/(brief)/build/build-pages.ts') ? readFileSync('app/(brief)/build/build-pages.ts', 'utf8') : '') + seed
for (const href of ['/build/governance', '/build/governance/coo']) {
  if (!events.includes(`'${href}'`)) fail.push(`${href} not in PRIVATE_PAGES`)
  if (!index.includes(`href: '${href}'`) && !index.includes(`'${href}', '/`)) fail.push(`${href} not on the /build index`)
}
if (!existsSync('public/downloads/frequency-coo-role-and-requirements.pdf')) fail.push('COO PDF missing')
if (!/frequency-coo-role-and-requirements\.pdf'[^\n]*X-Robots-Tag/.test(read('next.config.ts'))) fail.push('PDF has no X-Robots-Tag')
if (!cooHtml.includes('/downloads/frequency-coo-role-and-requirements.pdf')) fail.push('COO page does not link the PDF')
for (const [name, h] of [['governance', govHtml], ['coo', cooHtml]]) {
  if (!h.includes('mailto:hello@frequencylocal.com')) fail.push(`${name}: Talk to us is not wired`)
  if (/href=\\"#\\"/.test(h)) fail.push(`${name}: a placeholder href="#" remains`)
}
if (/id=\\"roadmap\\"/.test(govHtml)) fail.push('Roadmap section shipped before its phase names exist')
if (!govHtml.includes('id=\\"decisions\\"')) fail.push('Open decisions section missing')
if (fail.length) { console.error('LIVE-3690 FAIL\n- ' + fail.join('\n- ')); process.exit(1) }
console.log('LIVE-3690 ok')
