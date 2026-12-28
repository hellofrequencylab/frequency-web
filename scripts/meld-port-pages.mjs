#!/usr/bin/env node
// MELD PAGE PORT (LIVE-3383). Renders each of the export's page templates the way the export's own bundle.js would
// (icons, logos, doodles, stickers and drawings filled in), in jsdom, then writes the result to
// components/sites/meld-pages.ts as plain strings the server renders. Only mechanical changes are made:
//   · every `href="#"` becomes `meld:<door>` by the link's words (resolved to a real address per request, meld-public.tsx);
//   · sections that hold the export's SAMPLE people, places, events, products or quotes are cut, or left as a slot
//     (<!--meld:events-->, <!--meld:circles-->) that the live Space fills: nothing invented is ever published;
//   · forms the platform cannot answer (the group text, the contact forms) become the door they stand for;
//   · tokens gain the `--ml-` prefix (as scripts/meld-port-css.mjs does) and scripts and handlers are dropped;
//   · "every week" cadence lines lose the cadence (owner 2026-12-09: "Meld time should not be set").
// Usage: node scripts/meld-port-pages.mjs --ds <unzipped 03-design-system dir>
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { JSDOM } = require('jsdom')
const ROOT = process.cwd()
const dsArg = process.argv.indexOf('--ds')
if (dsArg < 0) { console.error('usage: node scripts/meld-port-pages.mjs --ds <dir>'); process.exit(1) }
const DS = process.argv[dsArg + 1]
const C = join(DS, 'components')

// The page templates the site serves, by address. Home is the site root.
const PAGES = {
  home: { src: 'HomePage', title: 'Meld · Working together on purpose', description: 'Free community coworking and collaboration for local business people in North County San Diego. Find a Circle, or start one.' },
  ways: { src: 'PageWays', title: 'Ways to meet | Meld', description: 'Coworking days, coffee meetups, mixers, breakouts, build teams and show and tell. Every way in is free.' },
  about: { src: 'PageAbout', title: 'About | Meld', description: 'Meld is Frequency\'s business branch: local business people who meet on purpose and help each other out.' },
  find: { src: 'PageFind', title: 'Find a Circle | Meld', description: 'Find a Meld Circle near you in North County, or start one.' },
  join: { src: 'PageJoin', title: 'Join free | Meld', description: 'Every way into Meld is free: member, host or Cornerstone.' },
  host: { src: 'PageHost', title: 'Host a Circle | Meld', description: 'Open your door to local business people. The host kit has everything for your first one.' },
}

// Sections built on the export's sample people, places, events, products or quotes. `slot` keeps the section and lets the
// live Space fill its list; `cut` removes it.
const SAMPLE = [
  { page: 'home', role: 'gatherings', act: 'slot', slot: 'events' },
  { page: 'home', role: 'chapters', act: 'slot', slot: 'circles' },
  { page: 'home', role: 'proof', act: 'cut' },
  { page: 'about', role: 'people', variant: 'grid', act: 'cut' },
  { page: 'ways', role: 'gatherings', act: 'slot', slot: 'events' },
  { page: 'ways', role: 'library', act: 'cut' },
  { page: 'find', role: 'chapters', variant: 'finder', act: 'slot', slot: 'circles' },
  { page: 'find', role: 'chapters', variant: 'timetable', act: 'cut' },
  { page: 'find', role: 'booking', act: 'cut' },
  { page: 'join', role: 'shop', act: 'cut' },
  { page: 'host', role: 'proof', act: 'cut' },
]

// A link's door, by its words. Anything unnamed goes home.
const DOORS = [
  [/^(find a circle|find a circle near you)$/i, 'find'],
  [/^(ways to meet|season 2|see more|see how the ask works|business breakouts|build teams)$/i, 'ways'],
  [/^(coworking day|coffee meetup|mixer|business breakout|build team|show and tell)\b/i, 'ways'],
  [/^(start one|start a circle)$/i, 'start'],
  [/^join free$/i, 'join'],
  [/^sign in$/i, 'signin'],
  [/^(about|the manifesto|meet the hosts)$/i, 'about'],
  [/^(become a cornerstone|become a host|host kit|get the host kit|host a coworking day)$/i, 'host'],
  [/^(contact us|questions|ask the maker|send)$/i, 'contact'],
  [/^privacy$/i, 'privacy'],
  [/^terms$/i, 'terms'],
  [/^instagram$/i, null],
]

const prefixNames = (() => {
  const tokens = readFileSync(join(DS, 'tokens.css'), 'utf8')
  const contract = new Set(readFileSync(join(ROOT, 'lib/theme/block-contract-tokens.ts'), 'utf8').match(/CORE_TOKEN_NAMES = \[([\s\S]*?)\] as const/)[1].match(/'--[a-z0-9-]+'/g).map((n) => n.slice(1, -1)))
  return new Set([...tokens.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]).filter((n) => !contract.has(n)))
})()
const prefix = (s) => s.replace(/--[a-z0-9-]+(?![a-z0-9-])/gi, (n) => (prefixNames.has(n) ? `--ml-${n.slice(2)}` : n))

// The export's bundle.js, with its drawings pointed at the served copies and its sticker ids made stable.
const bundle = readFileSync(join(C, 'bundle.js'), 'utf8')
  .replace(/var ILLUS=\{[^}]*\}/, 'var ILLUS={"circle-table":"/sites/meld/illustrations/circle-table.svg","ask-round":"/sites/meld/illustrations/ask-round.svg","focus":"/sites/meld/illustrations/focus.svg","lesson":"/sites/meld/illustrations/lesson.svg","venue":"/sites/meld/illustrations/venue.svg"}')
  .replace("'mstk'+Math.random().toString(36).slice(2,7)", "'mstk'+(window.__mstk=(window.__mstk||0)+1)")

function render(src) {
  const html = readFileSync(join(C, src, 'preview.html'), 'utf8').replace(/<script>Meld\.hydrate\(\)<\/script>/, '')
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true })
  dom.window.requestAnimationFrame = () => 0
  dom.window.eval(bundle)
  dom.window.Meld.hydrate(dom.window.document)
  return dom.window.document
}

const words = (el) => el.textContent.replace(/\s+/g, ' ').trim()
function door(el) {
  const t = words(el)
  if (el.classList.contains('m-hdr__logo') || el.querySelector('[data-logo]') || !t || /^home$/i.test(t)) return 'home'
  for (const [re, d] of DOORS) if (re.test(t)) return d
  return 'home'
}

function clean(doc, root, page) {
  for (const s of [...root.querySelectorAll('section.r[data-role]')]) {
    const rule = SAMPLE.find((r) => r.page === page && r.role === s.getAttribute('data-role') && (!r.variant || r.variant === s.getAttribute('data-variant')))
    if (!rule) continue
    if (rule.act === 'cut') { s.remove(); continue }
    const list = s.querySelector('[data-part="list"]')
    if (list) list.replaceWith(doc.createComment(`meld:${rule.slot}`))
    // The finder's town box filters nothing on a static page: the live list below it is the answer.
    for (const el of [...s.querySelectorAll('input, label[for]')]) el.remove()
    s.setAttribute('data-meld-slot', rule.slot)
  }
  // Forms the platform cannot answer become the door they stand for.
  for (const f of [...root.querySelectorAll('form')]) {
    const signup = f.classList.contains('m-footer__signup')
    const box = doc.createElement('div')
    box.className = f.className
    box.innerHTML = signup
      ? '<p class="m-label">Hear when a Circle opens near you</p><p class="m-small m-soft">Join free, pick your town, and we will tell you.</p><p style="margin-top:12px"><a class="m-btn m-btn--primary" style="display:inline-flex;min-height:var(--ml-tap-button);color:var(--ml-on-clay)" href="meld:join">Join free</a></p>'
      : '<div class="m-row"><a class="m-btn m-btn--primary" href="meld:contact">Send us a note<span class="m-btn__go">' + (f.querySelector('.m-btn__go')?.innerHTML ?? '') + '</span></a></div>'
    f.replaceWith(box)
  }
  for (const a of [...root.querySelectorAll('a[href="#"]')]) {
    const d = door(a)
    if (d === null) { (a.closest('li') ?? a).remove(); continue }
    a.setAttribute('href', `meld:${d}`)
  }
  // The town chip only names the town; "Ways to meet" opens its page.
  for (const b of [...root.querySelectorAll('button.m-hdr__town')]) { const s = doc.createElement('span'); s.className = b.className; s.innerHTML = b.innerHTML; b.replaceWith(s) }
  for (const b of [...root.querySelectorAll('button')].filter((b) => /^ways to meet$/i.test(words(b)))) {
    const a = doc.createElement('a'); a.setAttribute('href', 'meld:ways'); a.innerHTML = b.innerHTML; a.querySelector('.m-hdr__caret')?.remove(); b.replaceWith(a)
  }
  for (const el of [...root.querySelectorAll('[aria-current="page"]')]) el.removeAttribute('aria-current')
  for (const el of [...root.querySelectorAll('*')]) for (const at of [...el.attributes]) if (/^on/i.test(at.name)) el.removeAttribute(at.name)
}

// LIVE-3394: the Home gallery and Find's "Where we meet" carry no sample person, date or place, so they stay; their two
// sample lines lose the invented host and weekday, and the towns read as where Circles can meet, not where they do.
const fixWords = (s) => s
  .replace(/Rosa(['’])s Thursday coworking/g, 'Coworking time')
  .replace(/Circles meet in homes, businesses and public spaces\./g, 'Circles can meet in homes, businesses and public spaces.').replace(/help each other out, every week\./g, 'help each other out.').replace(/met every week, on purpose,/g, 'kept meeting, on purpose,')

// LIVE-3398: the export draws its galleries; the first two frames of "Real rooms, real work." carry Meld's real photos.
const PHOTOS = [
  { src: '/programs/meld/photo-kitchen.webp', alt: 'Four people working on laptops at a long kitchen table', caption: 'Coworking time' },
  { src: '/programs/meld/photo-writing.webp', alt: 'Four people writing in notebooks at a cafe window table', caption: 'Heads down, side by side' },
]
const placePhotos = (root) => {
  for (const g of [...root.querySelectorAll('section[data-role="gallery"]')]) {
    const frames = [...g.querySelectorAll('[data-part="item"] [data-part="media"]')]
    PHOTOS.forEach((ph, i) => {
      const f = frames[i]
      if (!f) return
      f.classList.remove('m-illus'); f.removeAttribute('data-illus'); f.setAttribute('data-photo', '')
      const img = f.querySelector('img')
      img.setAttribute('src', ph.src); img.setAttribute('alt', ph.alt)
      const cap = f.closest('[data-part="item"]').querySelector('[data-part="caption"]')
      if (cap) cap.textContent = ph.caption
    })
  }
}

const out = { pages: {} }
for (const [slug, p] of Object.entries(PAGES)) {
  const doc = render(p.src)
  const root = doc.querySelector('.m-root')
  clean(doc, root, slug)
  placePhotos(root)
  const main = root.querySelector('main')
  if (slug === 'home') {
    out.announce = root.querySelector('.m-announce')?.outerHTML ?? ''
    out.header = root.querySelector('header')?.outerHTML ?? ''
    out.footer = root.querySelector('footer')?.outerHTML ?? ''
  }
  out.pages[slug] = { title: p.title, description: p.description, html: fixWords(main ? main.innerHTML : '') }
}
// The phone sheet, from the Header template's open state.
{
  const doc = render('Header')
  const menu = doc.querySelector('nav.m-menu')
  clean(doc, menu, 'menu')
  out.menu = menu.outerHTML
}
// Frequency's one name for it (docs/NAMING.md, LIVE-918): "What's happening", never "What's on".
const finish = (s) => prefix(s).replace(/\s{2,}/g, ' ').replace(/What(['’])s on\b/g, 'What$1s happening')
  // LIVE-4873: Season 2 began Dec 21; the announcement names the season's span, not a start that has passed.
  .replace(/Season 2 starts Dec 21\./g, 'Season 2 runs Dec 21 to Mar 20.')
const body = `// GENERATED by scripts/meld-port-pages.mjs from the Meld design export's page templates. Do not edit by hand: re-run the port.
// A plain module (never 'use client'): the server page reads it. Links read \`meld:<door>\`; meld-public.tsx resolves them.

export const MELD_PAGE_SLUGS = ${JSON.stringify(Object.keys(PAGES))} as const
export type MeldPage = (typeof MELD_PAGE_SLUGS)[number]

export const MELD_ANNOUNCE = ${JSON.stringify(finish(out.announce))}
export const MELD_HEADER = ${JSON.stringify(finish(out.header))}
export const MELD_MENU = ${JSON.stringify(finish(out.menu))}
export const MELD_FOOTER = ${JSON.stringify(finish(out.footer))}

export const MELD_PAGES: Record<MeldPage, { title: string; description: string; html: string }> = ${JSON.stringify(Object.fromEntries(Object.entries(out.pages).map(([k, v]) => [k, { ...v, html: finish(v.html) }])), null, 1)}
`
writeFileSync(join(ROOT, 'components/sites/meld-pages.ts'), body)
console.log(Object.entries(out.pages).map(([k, v]) => `${k} ${v.html.length}`).join(', '), `header ${out.header.length} footer ${out.footer.length}`)
