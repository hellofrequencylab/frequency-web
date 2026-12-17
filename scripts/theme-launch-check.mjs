#!/usr/bin/env node
// pnpm check:theme-launch (docs/THEME-LAUNCH-GATE.md): the launch checklist for every public theme, as a probe. One row
// per theme per kit piece. Static rows read the repo; --live rows read https://frequencylocal.com; --shots also saves phone
// (390) and desktop (1440) screenshots of each /themes/<slug> page into .theme-launch/ for the eye pass.
//
//   node scripts/theme-launch-check.mjs                       static rows, every public theme
//   node scripts/theme-launch-check.mjs --theme=travel        one theme (gallery id, site id or slug)
//   node scripts/theme-launch-check.mjs --live                also fetch /themes/<slug>, every picture on it and its og:image,
//                                                             and read the page at 390 and 1440 for tall, cropped and overlapped pictures (line 12)
//   node scripts/theme-launch-check.mjs --live --shots        also screenshot each page at 390 and 1440 (Playwright)
//   node scripts/theme-launch-check.mjs --json                print the rows as JSON
//
// Exit 1 when any row FAILs. WARN rows are for the eye pass (sample dates and prices on shots, a design source kept outside git).
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const root = process.cwd()
const args = process.argv.slice(2)
const flag = (n) => args.includes(`--${n}`)
const only = (args.find((a) => a.startsWith('--theme=')) ?? '').slice('--theme='.length).split(',').filter(Boolean)
const BASE = (args.find((a) => a.startsWith('--base=')) ?? '--base=https://frequencylocal.com').slice('--base='.length)
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')
const exists = (p) => fs.existsSync(path.join(root, p))

// ── The public themes. A new public theme adds one line here in its release PR. ──────────────────────────────────────────
// gallery = id in the /themes gallery (kit-showcase/data.ts) · site = SiteThemeId · slug = /themes/<slug> · spot = Spotlight
// layout key (lib/spotlight/layouts.ts) · email = the theme's email module · source = its design system, in git or the
// project files.
const THEMES = [
  { gallery: 'new-world', site: 'new-world', slug: 'new-world', spot: 'new-world', email: 'lib/theme/new-world-kit-email.ts', source: 'docs/design-systems/new-world' },
  { gallery: 'network', site: 'network-kit', slug: 'network', spot: 'network-kit', email: 'lib/theme/network-kit-email.ts', source: 'docs/design-systems/network' },
  { gallery: 'services', site: 'services', slug: 'services', spot: 'services', email: 'lib/theme/services-kit-email.ts', source: 'docs/design-systems/services' },
  { gallery: 'designer', site: 'designer', slug: 'designer', spot: 'designer-kit', email: 'lib/theme/designer-kit-email.ts', source: 'docs/design-systems/designer' },
  { gallery: 'bold', site: 'bold', slug: 'bold', spot: 'bold', email: 'lib/theme/house-kit-email.ts', source: 'docs/design-systems/bold' },
  { gallery: 'temple', site: 'temple-kit', slug: 'temple', spot: 'temple-kit', email: 'lib/theme/temple-kit-email.ts', source: 'docs/design-systems/temple' },
  { gallery: 'cyberwitch', site: 'cyberwitch', slug: 'cyberwitch', spot: 'cyberwitch', email: 'lib/theme/cyberwitch-kit-email.ts', source: 'docs/design-systems/cyberwitch' },
  { gallery: 'wildheart', site: 'wildheart', slug: 'wildheart', spot: 'wildheart', email: 'lib/theme/house-kit-email.ts', source: 'docs/design-systems/wildheart' },
  { gallery: 'nocturne', site: 'midnight', slug: 'nocturne', spot: 'midnight', email: 'lib/theme/nocturne-kit-email.ts', source: 'docs/design-systems/nocturne' },
  { gallery: 'honey', site: 'free-human', slug: 'free-human', spot: 'free-human', email: 'lib/theme/free-human-email.ts', source: 'docs/design-systems/free-human' },
  { gallery: 'mindless', site: 'mindless', slug: 'mindless', spot: 'mindless', email: 'lib/theme/mindless-kit-email.ts', source: 'docs/design-systems/mindless' },
  { gallery: 'travel', site: 'travel', slug: 'travel', spot: 'travel', email: 'lib/theme/travel-kit-email.ts', source: 'project-files: travel-theme-2026-12-08' },
  { gallery: 'celestial', site: 'celestial', slug: 'celestial', spot: 'celestial', email: 'lib/theme/celestial-kit-email.ts', source: 'project-files: Celestial Table export (private twin)' },
  { gallery: 'cowork', site: 'cowork', slug: 'cowork', spot: 'cowork', email: 'lib/theme/cowork-kit-email.ts', source: 'docs/design-systems/meld' },
  { gallery: 'craftsman', site: 'craftsman', slug: 'craftsman', spot: 'craftsman', email: 'lib/theme/house-kit-email.ts', source: 'project-files: Aiden Tyack design system (private twin)' },
  { gallery: 'boutique', site: 'boutique', slug: 'boutique', spot: 'boutique', email: 'lib/theme/boutique-kit-email.ts', source: 'project-files: Shear export (private twin)' },
  { gallery: 'alloy', site: 'alloy', slug: 'alloy', spot: 'alloy', email: 'lib/theme/alloy-kit-email.ts', source: 'repo: lib/theme/alloy.ts, the alchemist redesign (owner 2026-12-17)' },
]

// Real people and businesses that must never appear in a public kit (client Spaces and private themes). Lower case.
const REAL_NAMES = ['daniel tyack', 'aiden tyack', 'shear karma', 'copper armory', 'hearts on fire', 'jack up the vibe', 'royal temple', 'celestial table', 'house of fates', 'meghan', 'emily rajcic', 'feargal', 'somatelligence', 'danieltyack', 'aidentyack']

const rows = []
const row = (theme, piece, status, note) => rows.push({ theme, piece, status, note })

// ── Registries, read as text (no build, no TypeScript). ──────────────────────────────────────────────────────────────────
const data = read('components/frequency/site/pages/themes/kit-showcase/data.ts')
const galleryEntry = (id) => {
  const i = data.indexOf(`{id:'${id}',`)
  return i < 0 ? '' : data.slice(i, data.indexOf('t:{bg:', i))
}
const spd = (() => {
  const m = data.match(/export const SPD=(\{.*\});/)
  return m ? JSON.parse(m[1]) : {}
})()
const editorOf = Object.fromEntries([...read('lib/sites/site-render-style.ts').match(/EDITOR_THEME_OF[^{]*\{([^}]*)\}/)[1].matchAll(/'?([\w-]+)'?:\s*'(\w+)'/g)].map((m) => [m[1], m[2]]))
const live = new Set([...read('lib/sites/editor/state.ts').match(/WEBSITE_THEMES_LIVE[^[]*\[([^\]]*)\]/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]))
const retired = new Set([...read('lib/theme/site-style.ts').match(/RETIRED_FROM_PICKERS[^[]*\[([^\]]*)\]/)[1].matchAll(/'([\w-]+)'/g)].map((m) => m[1]))
const layouts = read('lib/spotlight/layouts.ts')
const registry = read('lib/sites/kits/registry.ts')
const catalog = read('lib/email-samples/catalog.ts')
const assetsReady = read('lib/themes/library-assets.ts')
const route = read('app/(marketing)/themes/[theme]/page.tsx')
const featureIds = (read('lib/themes/theme-feature-data.ts').match(/export type ThemeFeatureId = ([^\n]*)/)?.[1] ?? '').match(/'[\w-]+'/g)?.map((s) => s.slice(1, -1)) ?? []
const staticPage = (slug) => exists(`app/(marketing)/themes/${slug}/page.tsx`)

function staticRows(t) {
  const name = t.gallery
  const entry = galleryEntry(t.gallery)
  // 1. Source
  if (t.source.startsWith('docs/')) row(name, '1 Design-system source', exists(t.source) ? 'PASS' : 'FAIL', t.source)
  else row(name, '1 Design-system source', 'WARN', `${t.source} (outside git: confirm by hand)`)
  // 2. Tokens: Day and Night, accents
  // Registers come from the theme's manifest (what the editor offers), the gallery card's `modes` only when the manifest is silent.
  const manifestPath = `lib/themes/manifests/${t.site}.manifest.json`
  const reg = exists(manifestPath) ? JSON.parse(read(manifestPath)).editor?.dials?.register : null
  const modes = reg && typeof reg === 'object' ? (reg.supported ? 2 : 1) : reg === 'supported' ? 2 : reg === 'fixed' ? 1 : Number(entry.match(/modes:(\d)/)?.[1] ?? 0)
  const accents = [...(entry.match(/accents:\[(.*?)\]/)?.[1] ?? '').matchAll(/\{(?:id:'([\w-]+)',)?label:'([^']+)'[^}]*?(?:set:'([\w-]+)')?\}/g)].map((m) => ({ id: m[1], label: m[2], set: m[3] }))
  row(name, '2 Tokens (Day/Night, accents)', entry && accents.length >= 3 ? 'PASS' : 'FAIL', `${modes === 2 ? 'two registers' : 'one register'}, ${accents.length} accents (${accents.map((a) => a.label).join(', ')})`)
  // 3. Website kit pages
  const editor = editorOf[t.site]
  const kitLines = registry.split('\n').filter((l) => l.includes(`theme: '${editor}'`)).length
  const kitIndex = new RegExp(`${t.site.replace(/-kit$/, '').replace(/-/g, '_').toUpperCase()}(_PROFILE)?_KIT_INDEX`).test(registry) || kitLines > 0 || /PROFILE_THEMES/.test(registry)
  row(name, '3 Website kit pages', editor && kitIndex ? 'PASS' : 'FAIL', `editor ${editor ?? 'none'}${kitLines ? `, ${kitLines} kit entries` : ''}`)
  // 4. Spotlight layouts
  const spotKey = t.spot.includes('-') ? `'${t.spot}':` : `${t.spot}:`
  const priv = (layouts.match(/MORE_PRIVATE_LAYOUT_PREFIXES = \[([^\]]*)\]/)?.[1] ?? '') + (layouts.match(/PRIVATE_LAYOUT_PREFIXES = \[([^\]]*)\]/)?.[1] ?? '')
  const spotPrefix = layouts.split('\n').find((l) => l.trim().startsWith(spotKey))?.match(/`([\w-]+:)\$\{n\}`|id: '([\w-]+:)/) ?? []
  const prefix = spotPrefix[1] ?? spotPrefix[2]
  const isPrivate = prefix && priv.includes(`'${prefix}'`)
  row(name, '4 Spotlight layouts', layouts.includes(spotKey) ? 'PASS' : 'FAIL', `${prefix ?? 'own list'}${isPrivate ? ' (Space Spotlight only, kept off member Spotlights by design)' : ''}`)
  // 5. Emails
  const emailMod = path.basename(t.email, '.ts')
  row(name, '5 Emails', exists(t.email) && catalog.includes(emailMod) ? 'PASS' : 'FAIL', `${t.email}${catalog.includes(emailMod) ? ' in the sample catalog' : ' NOT in lib/email-samples/catalog.ts'}`)
  // 6. Share card
  const share = `public/brand/theme-share/${t.site}.jpg`
  row(name, '6 Share card', exists(share) ? 'PASS' : 'FAIL', share)
  // 7. Gallery card: real shots for every accent
  const dir = entry.match(/dir:'([\w-]+)'/)?.[1]
  const missing = []
  for (const a of accents) for (const k of ['site', 'spot', 'email']) for (const sm of ['', '.sm']) {
    const p = a.set ? `public/themes-index/s/accent/${a.set}${k}${sm}.webp` : `public/themes-index/s/themes/${dir}/shots/${a.id}-${k}${sm}.webp`
    if (!exists(p)) missing.push(path.basename(p))
  }
  row(name, '7 Gallery card shots (every accent)', dir && !missing.length ? 'PASS' : 'FAIL', missing.length ? `missing ${missing.length}: ${missing.slice(0, 6).join(', ')}` : `${accents.length} accents x site/spot/email`)
  // 8. /themes/<slug> page: which component draws it, and whether its pictures exist
  if (staticPage(t.slug)) row(name, '8 Theme page pictures', 'PASS', `own page app/(marketing)/themes/${t.slug} (live check reads it)`)
  else if (featureIds.includes(t.site)) {
    const shots = ['site', 'spot', 'spacedesk', 'email']
    const miss = shots.filter((s) => !exists(`public/brand/theme-pages/${t.site}/${s}.jpg`))
    const missNight = modes === 2 ? ['site', 'spot', 'email'].filter((s) => !exists(`public/brand/theme-pages/${t.site}/night/${s}.jpg`)) : []
    if (miss.length) row(name, '8 Theme page pictures', 'FAIL', `feature page missing ${miss.join(', ')}`)
    else if (missNight.length) row(name, '8 Theme page pictures', 'WARN', `feature page shows one register only: the theme has two, no night/ shots (${missNight.join(', ')})`)
    else row(name, '8 Theme page pictures', 'PASS', `feature page, ${modes === 2 ? 'both registers' : 'one register'} shot`)
  } else {
    const slots = ['kit', 'website', 'spotlight', 'email', 'space', 'share']
    const miss = slots.filter((s) => !assetsReady.includes(`'${t.site}/${s}'`))
    // The generic kit page (FrequencyThemeKit) draws a collage and text-only cards: a public theme never launches on it, even with
    // every slot ready (Boutique, 2026-12-17). Give it a THEME_FEATURES entry (lib/themes/theme-feature-data.ts) or its own route.
    row(name, '8 Theme page pictures', 'FAIL', `generic kit page${miss.length ? ` with "picture on the way" for ${miss.join(', ')}` : ''}: a public theme needs a feature page (THEME_FEATURES entry) or its own route`)
  }
  void route
  // 9. Editor pickers + starter kit
  const inLive = editor && live.has(editor)
  const off = !retired.has(t.site)
  row(name, '9 Editor pickers + starter kit', inLive && off ? 'PASS' : 'FAIL', `${inLive ? 'in WEBSITE_THEMES_LIVE' : 'NOT in WEBSITE_THEMES_LIVE'}, ${off ? 'offered in pickers' : 'still in RETIRED_FROM_PICKERS'}`)
  // 10. Generic content: the gallery sample line, the email module and the kit files named for the theme
  const sample = JSON.stringify(spd[t.gallery] ?? [])
  const files = [t.email, ...fs.readdirSync(path.join(root, 'lib/sites/kits')).filter((f) => f.startsWith(t.site.replace(/-kit$/, '')) && f.endsWith('.ts') && !f.includes('.test.')).map((f) => `lib/sites/kits/${f}`)].filter(exists)
  const hits = []
  for (const f of files) {
    // Comments may name the private twin a public kit was made from; only what renders counts.
    const src = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').toLowerCase()
    for (const n of REAL_NAMES) if (src.includes(n)) hits.push(`${n} in ${f}`)
  }
  const dated = sample.match(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/)
  if (hits.length) row(name, '10 Generic content', 'FAIL', hits.slice(0, 4).join('; '))
  else row(name, '10 Generic content', dated ? 'WARN' : 'PASS', dated ? `gallery Spotlight sample carries a calendar date ("${dated[0]}"): use a weekday + time` : `${files.length} files scanned, no real names`)
}

async function liveRows(t, browser, shots) {
  const name = t.gallery
  const url = `${BASE}/themes/${t.slug}`
  const res = await fetch(url, { redirect: 'manual' })
  const html = await res.text()
  const otw = (html.match(/picture on the way/g) ?? []).length
  const srcs = [...new Set([...html.matchAll(/<img[^>]*?\ssrc="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&')))]
  const og = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1]
  const bad = []
  for (const s of [...srcs, ...(og ? [og] : [])]) {
    const u = s.startsWith('http') ? s : `${BASE}${s}`
    const r = await fetch(u, { method: 'GET' }).catch(() => null)
    if (!r || r.status !== 200) bad.push(`${r?.status ?? 'ERR'} ${s.slice(0, 80)}`)
  }
  row(name, '8 Theme page live', res.status === 200 && !otw && !bad.length && srcs.length >= 3 ? 'PASS' : 'FAIL', `${res.status}, ${otw} "picture on the way", ${srcs.length} pictures, ${bad.length} broken${bad.length ? `: ${bad.slice(0, 3).join('; ')}` : ''}${og ? '' : ', no og:image'}`)
  // The whole document, scripts and data included: a real name in the page's payload ships as surely as one in its text.
  const text = html.toLowerCase()
  const names = REAL_NAMES.filter((n) => text.includes(n))
  row(name, '10 Generic content (live page)', names.length ? 'FAIL' : 'PASS', names.length ? names.join(', ') : 'no real names on the page')
  if (browser) {
    const dir = path.join(root, '.theme-launch')
    if (shots) fs.mkdirSync(dir, { recursive: true })
    for (const w of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width: w, height: w === 390 ? 844 : 900 } })
      await page.goto(url, { waitUntil: 'load', timeout: 60000 })
      await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)) } window.scrollTo(0, 0) })
      await page.waitForTimeout(800)
      if (shots) await page.screenshot({ path: path.join(dir, `${name}-${w}.png`), fullPage: true })
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      const layout = [...(await page.evaluate(LAYOUT_FAULTS)), ...(await page.evaluate(COVERED_HEADINGS))]
      await page.close()
      const label = w === 390 ? 'Phone 390' : 'Desktop 1440'
      row(name, `11 ${label}`, overflow > 1 ? 'FAIL' : 'PASS', overflow > 1 ? `page scrolls sideways by ${overflow}px` : shots ? `.theme-launch/${name}-${w}.png (look at it)` : 'no sideways scroll')
      row(name, `12 Layout ${label}`, layout.length ? 'FAIL' : 'PASS', layout.length ? layout.slice(0, 4).join('; ') : 'no picture taller than 1.5 screens, none cropped past half, no heading overlapped')
    }
  }
}

// Line 12 (HYG-274): what a person sees at a glance and the counts above cannot. Runs in the page, so it is self-contained.
// - Tall: any picture drawn taller than 1.5 viewports (a Spotlight shot three screens tall).
// - Cropped: object-fit cover/none showing under half of the picture, or a clipping box hiding over half of it (a collage cut in its frame).
// - Overlap: an in-flow picture or card drawn across a heading it is not part of (a heading over the last card).
function LAYOUT_FAULTS() {
  const vh = window.innerHeight
  const out = []
  const sy = window.scrollY
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top + sy, w: r.width, h: r.height } }
  const nameOf = (el) => (el.getAttribute('alt') || el.currentSrc || el.className || el.tagName).toString().split('/').pop().slice(0, 40)
  const imgs = [...document.querySelectorAll('main img')].filter((i) => i.naturalWidth > 0 && i.getBoundingClientRect().width > 40)
  const heads = [...document.querySelectorAll('main h1, main h2, main h3')].map(box)
  // A backdrop (a hero photo with the page's heading drawn on it) is cropped to fill on purpose.
  const backdrop = (b) => heads.some((h) => h.x + h.w / 2 > b.x && h.x + h.w / 2 < b.x + b.w && h.y + h.h / 2 > b.y && h.y + h.h / 2 < b.y + b.h)
  for (const img of imgs) {
    const b = box(img)
    if (b.h > vh * 1.5) out.push(`picture ${Math.round(b.h)}px tall (${(b.h / vh).toFixed(1)} screens): ${nameOf(img)}`)
    if (backdrop(b)) continue
    const fit = getComputedStyle(img).objectFit
    if (fit === 'cover' || fit === 'none') {
      const ni = img.naturalWidth / img.naturalHeight, nb = b.w / b.h
      const shown = fit === 'cover' ? Math.min(ni, nb) / Math.max(ni, nb) : Math.min(1, b.w / img.naturalWidth) * Math.min(1, b.h / img.naturalHeight)
      if (shown < 0.5) out.push(`picture shows ${Math.round(shown * 100)}% of itself (object-fit ${fit}): ${nameOf(img)}`)
    }
    for (let p = img.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p)
      if (cs.overflow === 'visible' && cs.overflowX === 'visible' && cs.overflowY === 'visible') continue
      if (cs.overflowX === 'auto' || cs.overflowX === 'scroll' || cs.overflowY === 'auto' || cs.overflowY === 'scroll') break
      const c = box(p)
      const iw = Math.max(0, Math.min(b.x + b.w, c.x + c.w) - Math.max(b.x, c.x)), ih = Math.max(0, Math.min(b.y + b.h, c.y + c.h) - Math.max(b.y, c.y))
      const seen = (iw * ih) / (b.w * b.h)
      if (seen < 0.5) out.push(`picture ${Math.round(seen * 100)}% visible in its frame: ${nameOf(img)}`)
      break
    }
  }
  const inFlow = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'absolute' || p === 'fixed') return false } return true }
  const things = [...imgs, ...document.querySelectorAll('main article, main [class*="card" i]')].filter(inFlow)
  for (const h of document.querySelectorAll('main h1, main h2, main h3')) {
    if (!inFlow(h) || !h.textContent.trim()) continue
    const hb = box(h)
    if (!hb.w || !hb.h) continue
    for (const t of things) {
      if (t.contains(h) || h.contains(t)) continue
      const tb = box(t)
      const iw = Math.min(hb.x + hb.w, tb.x + tb.w) - Math.max(hb.x, tb.x), ih = Math.min(hb.y + hb.h, tb.y + tb.h) - Math.max(hb.y, tb.y)
      if (iw > 4 && ih > 4 && (iw * ih) / (hb.w * hb.h) > 0.15) { out.push(`heading "${h.textContent.trim().slice(0, 30)}" overlaps ${t.tagName === 'IMG' ? 'picture' : 'card'} ${nameOf(t)}`); break }
    }
  }
  return [...new Set(out)]
}

// A heading something else is drawn on top of: scroll to each one and ask what the page draws at three points along its first line.
async function COVERED_HEADINGS() {
  const out = []
  for (const h of document.querySelectorAll('main h1, main h2, main h3')) {
    if (!h.textContent.trim() || getComputedStyle(h).visibility === 'hidden') continue
    h.scrollIntoView({ block: 'center' })
    await new Promise((r) => setTimeout(r, 30))
    const range = document.createRange()
    range.selectNodeContents(h)
    const line = range.getClientRects()[0]
    if (!line || !line.width) continue
    const ys = line.top + line.height / 2
    const hits = [0.2, 0.5, 0.8].map((f) => document.elementFromPoint(line.left + line.width * f, ys)).filter((e) => e && !h.contains(e) && !e.contains(h))
    if (hits.length >= 2) out.push(`heading "${h.textContent.trim().slice(0, 30)}" is drawn under ${(hits[0].className || hits[0].tagName).toString().slice(0, 30)}`)
  }
  window.scrollTo(0, 0)
  return out
}

const pick = THEMES.filter((t) => !only.length || only.some((o) => [t.gallery, t.site, t.slug].includes(o)))
if (!pick.length) {
  console.error(`theme-launch-check: no public theme matches ${only.join(',')}. Add it to THEMES in this file in its release PR.`)
  process.exit(1)
}
for (const t of pick) staticRows(t)
if (flag('live')) {
  // Line 11 and 12 read the page in a browser: the repo's @playwright/test, else the machine's global playwright (the cloud box).
  const req = createRequire(path.join(root, 'package.json'))
  let pw
  try { pw = req('@playwright/test') } catch { pw = req('playwright') }
  const browser = await pw.chromium.launch({ executablePath: fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined })
  for (const t of pick) await liveRows(t, browser, flag('shots'))
  await browser?.close()
}

if (flag('json')) console.log(JSON.stringify(rows, null, 2))
else {
  const mark = { PASS: '✅', WARN: '⚠️ ', FAIL: '🔴' }
  let last = ''
  for (const r of rows) {
    if (r.theme !== last) console.log(`\n${r.theme}`)
    last = r.theme
    console.log(`  ${mark[r.status]} ${r.piece}: ${r.note}`)
  }
  const n = (s) => rows.filter((r) => r.status === s).length
  console.log(`\n${n('PASS')} pass, ${n('WARN')} warn, ${n('FAIL')} fail across ${pick.length} themes`)
}
process.exit(rows.some((r) => r.status === 'FAIL') ? 1 : 0)
