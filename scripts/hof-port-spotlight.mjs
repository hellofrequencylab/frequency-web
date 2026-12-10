#!/usr/bin/env node
// HEARTS ON FIRE SPOTLIGHT PORT (LIVE-3403). Renders the export's own Spotlight (kit/kit-surfaces.jsx `Spotlight`, through the
// export's compiled components/bundle.js and React) at phone width, and writes each look's markup to
// components/spotlight/hearts-on-fire-spotlight-kit.ts. The export's code draws every look; only its SAMPLE data is swapped:
//   · the doors are Hearts on Fire's real ones (What's happening, Find a circle, The program year, Start a circle, Ask a
//     question) with plain truths for their small lines, never the sample counts, prices or dates;
//   · the head line and the Story words drop "every other week" (no set cadence on a Program, owner 2026-12-09);
//   · Calendar first draws one template row (placeholders) the live Space fills with its real gatherings, or an empty line;
//   · Shop front (sample sessions and prices) and Profile (a sample bio with set days) draw the Stack;
//   · the QR door is a drawing, not a code, so it is dropped; the Partner badge stays.
// Every clickable becomes `hof:<door>`; components/spotlight/hearts-on-fire-kit-layouts.tsx resolves them.
// Usage: node scripts/hof-port-spotlight.mjs --ds <unzipped Hearts-on-Fire-Design-System dir>
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, extname } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const pw = (() => { try { return require('playwright') } catch { return require('/opt/node22/lib/node_modules/playwright') } })()
const { JSDOM } = require('jsdom')
const ROOT = process.cwd()
const dsArg = process.argv.indexOf('--ds')
if (dsArg < 0) { console.error('usage: node scripts/hof-port-spotlight.mjs --ds <dir>'); process.exit(1) }
const DS = process.argv[dsArg + 1]
const HOST = 'http://hof.export'
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' }

// The export's looks, by its own ids, and the Frequency look each fills.
const LOOKS = { stack: 'stack', cardwall: 'card-wall', story: 'story', calendar: 'calendar-first' }
const DOORS = [
  { t: 'What’s happening', title: 'What’s happening', meta: 'Circle Nights on the calendar', door: 'events' },
  { t: 'Find your people', title: 'Find a circle', meta: 'Circles across North County', door: 'circles' },
  { t: 'Find a chapter', title: 'The program year', meta: 'Twelve modules, four seasons', door: 'year' },
  { t: 'Plans', title: 'Start a circle', meta: 'The framework, the run sheet, host training', door: 'start' },
  { t: 'Ask a question', title: 'Ask a question', meta: 'A host writes back', door: 'ask' },
]
const TEXT_EDITS = [
  ['Men’s circles every other week, North County.', 'A year of men’s work, one circle at a time.'],
  ['Every other week, men in North County sit in a circle and tell the truth. Your first night is free. Come sit with us.', 'Men in North County sit in a circle and tell the truth. Your first night is free. Come sit with us.'],
]
const SLOT = { d: '2099-01-01', dow: '§DOW§', day: '§DAY§', mon: '§MON§', t: '§TIME§', title: '§TITLE§', where: '§WHERE§', spots: '§SPOTS§', state: 'upcoming' }

const browser = await pw.chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } })
const page = await ctx.newPage()
await page.route(`${HOST}/**`, async (route) => {
  const rel = decodeURIComponent(new URL(route.request().url()).pathname.slice(1))
  if (!existsSync(join(DS, rel))) return route.fulfill({ status: 404, body: '' })
  await route.fulfill({ status: 200, contentType: MIME[extname(rel)] || 'application/octet-stream', body: readFileSync(join(DS, rel)) })
})
await page.goto(`${HOST}/components/KitSpotlight/preview.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.HOFKit && window.HOFKit.Spotlight)

const out = {}
for (const [id, look] of Object.entries(LOOKS)) {
  const html = await page.evaluate(async ({ id, DOORS, SLOT }) => {
    const K = window.HOFKit
    K.doorsFor = () => DOORS.map(({ t, title, meta }) => ({ t, title, meta }))
    K.mainAction = () => 'Book'
    K.S.events.splice(0, K.S.events.length, SLOT)
    const host = document.createElement('div')
    host.style.width = '390px'
    document.body.replaceChildren(host)
    window.ReactDOM.createRoot(host).render(window.React.createElement(K.Spotlight, { layout: id, door: 'button', card: 'solid' }))
    await new Promise((r) => setTimeout(r, 300))
    const root = host.firstElementChild
    // The same style repair as the website port (scripts/hof-port-pages.mjs): a var() shorthand followed by a longhand
    // serializes empty, so those style attributes are rewritten from React's own style object.
    const UNITLESS = new Set(['flex', 'flexGrow', 'flexShrink', 'fontWeight', 'lineHeight', 'opacity', 'order', 'zIndex', 'gridColumn', 'gridRow', 'aspectRatio'])
    const kebab = (k) => (k.startsWith('--') ? k : k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`))
    for (const el of root.querySelectorAll('[style]')) {
      if (!/:\s*;/.test(el.getAttribute('style'))) continue
      const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'))
      const style = key && el[key].style
      if (!style) continue
      el.setAttribute('style', Object.entries(style).filter(([, v]) => v != null && v !== '' && typeof v !== 'boolean')
        .map(([k, v]) => `${kebab(k)}: ${typeof v === 'number' && v !== 0 && !UNITLESS.has(k) && !k.startsWith('--') ? `${v}px` : v};`).join(' '))
    }
    // Doors: each door row or card by its title, the main button by its words.
    const words = (el) => el.textContent.replace(/\s+/g, ' ').trim()
    for (const d of DOORS) {
      // The door's own box: it holds this door's words and no other door's, and its parent is not such a box too.
      const own = (el) => el && words(el).startsWith(d.title) && words(el).includes(d.meta) && DOORS.every((o) => o === d || !words(el).includes(o.meta))
      const hit = [...root.querySelectorAll('div')].filter((el) => own(el) && !own(el.parentElement))
      for (const el of hit) el.setAttribute('data-hof-door', d.door)
    }
    for (const b of root.querySelectorAll('button')) if (/Visit a Circle Night/.test(words(b))) b.setAttribute('data-hof-door', 'visit')
    // Calendar first's per-date button opens that gathering: `hof:spot`, swapped for the event's own link per row.
    for (const b of root.querySelectorAll('button')) if (/^Save a spot$/.test(words(b))) b.setAttribute('data-hof-door', 'spot')
    // A <button> door becomes a link; whatever the browser draws differently for the link is written onto it.
    const PROPS = ['color', 'text-decoration-line', 'display', 'text-align', 'cursor', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'background-color', 'align-items', 'justify-content', 'box-sizing', 'width']
    for (const el of [...root.querySelectorAll('[data-hof-door]')]) {
      const a = document.createElement('a')
      for (const at of el.attributes) if (!/^(type|disabled)$/.test(at.name)) a.setAttribute(at.name, at.value)
      a.setAttribute('href', `hof:${el.getAttribute('data-hof-door')}`)
      a.removeAttribute('data-hof-door')
      a.innerHTML = el.innerHTML
      el.after(a)
      const want = getComputedStyle(el); const got = getComputedStyle(a)
      // A colour the door only inherited stays inherited (the preview frame sets none); a link keeps its own pointer.
      const fix = PROPS.filter((k) => k !== 'cursor' && want.getPropertyValue(k) !== got.getPropertyValue(k))
        .map((k) => `${k}: ${k === 'color' && !el.style.color ? 'inherit' : want.getPropertyValue(k)};`)
      // A button's own border is already in its style; only a browser-drawn one is written out.
      if (el.tagName === 'BUTTON' && !/(^|;)\s*border\s*:/.test(el.getAttribute('style') ?? '')) fix.push(`border-style: ${want.borderTopStyle}; border-width: ${want.borderTopWidth}; border-color: ${want.borderTopColor};`)
      a.setAttribute('style', `${a.getAttribute('style') ?? ''} ${fix.join(' ')}`.trim())
      el.remove()
    }
    // The QR door is a drawing of a code, not one: drop it (its row keeps the Partner badge).
    for (const el of root.querySelectorAll('div')) if (/^Share this page/.test(words(el)) && el.querySelector('div[style*="repeat(9"]')) { el.remove(); break }
    for (const el of root.querySelectorAll('*')) for (const at of [...el.attributes]) if (/^on/i.test(at.name)) el.removeAttribute(at.name)
    return root.outerHTML
  }, { id, DOORS, SLOT })
  out[look] = html
}
await browser.close()

const prefixNames = (() => {
  const css = ['colors', 'typography', 'spacing', 'shape', 'patterns', 'depth', 'base'].map((n) => readFileSync(join(DS, 'tokens', `${n}.css`), 'utf8')).join('\n')
  const contract = new Set(readFileSync(join(ROOT, 'lib/theme/block-contract-tokens.ts'), 'utf8').match(/CORE_TOKEN_NAMES = \[([\s\S]*?)\] as const/)[1].match(/'--[a-z0-9-]+'/g).map((n) => n.slice(1, -1)))
  return new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]).filter((n) => !contract.has(n)))
})()
const prefix = (s) => s.replace(/--[a-z0-9-]+(?![a-z0-9-])/gi, (n) => (prefixNames.has(n) ? `--hf-${n.slice(2)}` : n))
const finish = (html, look) => {
  let s = html
  for (const [from, to] of TEXT_EDITS) s = s.split(from).join(to)
  s = s.replace(/(?:\.\.\/\.\.\/)?assets\/(photos|logo)\/([A-Za-z0-9._-]+\.(?:jpg|png))/g, '/sites/hearts-on-fire/$1/$2')
    .replace(/http:\/\/hof\.export\/vendor\/lucide\/([a-z0-9-]+\.svg)/g, '/sites/hearts-on-fire/icons/$1')
  if (look === 'calendar-first') {
    // The template row: the one sample-slot event the export drew, kept whole with its placeholders, and taken out of the page.
    const dom = new JSDOM(`<body>${s}</body>`)
    const doc = dom.window.document
    const row = [...doc.querySelectorAll('article')].find((el) => el.textContent.includes('§TITLE§'))
    if (!row) throw new Error('calendar template row not found')
    if (!row.innerHTML.includes('hof:spot')) throw new Error('calendar row has no Save a spot link')
    out.calendarRow = prefix(row.outerHTML.replace('hof:spot', '§HREF§')).replace(/\s{2,}/g, ' ')
    row.replaceWith(doc.createComment('hof:spcal'))
    s = doc.body.innerHTML
  }
  const left = s.match(/every other week|fortnight|\$\d|14 circles|Tue Dec|Carlsbad · Tue|@heartsonfire|Instagram/i)
  if (left) throw new Error(`${look}: sample left in: ${left[0]}`)
  return prefix(s).replace(/\s{2,}/g, ' ')
}
const looks = Object.fromEntries(Object.values(LOOKS).map((l) => [l, finish(out[l], l)]))
looks['shop-front'] = looks.stack
looks.profile = looks.stack
for (const [l, h] of Object.entries(looks)) if (/§/.test(h)) throw new Error(`${l}: placeholder left in`)

const icons = new Set([...Object.values(looks).join('').matchAll(/\/sites\/hearts-on-fire\/icons\/([a-z0-9-]+\.svg)/g)].map((m) => m[1]))
for (const f of icons) if (!existsSync(join(ROOT, 'public/sites/hearts-on-fire/icons', f))) writeFileSync(join(ROOT, 'public/sites/hearts-on-fire/icons', f), readFileSync(join(DS, 'vendor/lucide', f)))

const body = `// GENERATED by scripts/hof-port-spotlight.mjs from the Hearts on Fire design export's Spotlight (kit/kit-surfaces.jsx). Do not edit by
// hand: re-run the port. A plain module (never 'use client'). Links read \`hof:<door>\`; components/spotlight/hearts-on-fire-kit-layouts.tsx
// resolves them and fills Calendar first's <!--hof:spcal--> with HOF_SPOTLIGHT_ROW, one per real gathering.

export const HOF_SPOTLIGHT: Record<'stack' | 'card-wall' | 'story' | 'calendar-first' | 'shop-front' | 'profile', string> = ${JSON.stringify(looks, null, 1)}

/** One Calendar first row; §MON§ §DAY§ §DOW§ §TIME§ §TITLE§ §WHERE§ §SPOTS§ are filled per gathering. */
export const HOF_SPOTLIGHT_ROW = ${JSON.stringify(out.calendarRow)}
`
writeFileSync(join(ROOT, 'components/spotlight/hearts-on-fire-spotlight-kit.ts'), body)
console.log(Object.entries(looks).map(([l, h]) => `${l} ${h.length}`).join(', '), '| icons', [...icons].join(' '))
