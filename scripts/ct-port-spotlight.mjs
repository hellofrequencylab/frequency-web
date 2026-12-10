#!/usr/bin/env node
// THE CELESTIAL TABLE SPOTLIGHT PORT. Reads the export's Spotlight template (components/Spotlight/preview.html: six phone
// looks) and writes components/spotlight/celestial-table-spotlight-kit.ts, each look as a plain string with its icons drawn
// in (the export's own symbols). Only mechanical changes are made:
//   · every image points at the served copy (public/sites/celestial-table);
//   · every `href="#"` becomes `ct:<door>` by the link's words; the tab bar's four labels become links to their doors;
//   · the next-feast words the export wrote for the Winter Solstice become fields (§name§, §date§ …), filled per request from
//     the Space's next live feast, and Calendar first's four sample rows become one row template and a slot that the live
//     calendar fills (<!--ct:spcal-->);
//   · Shop front draws Stack: the export's shop is a sample shop (the Program sells nothing yet).
// Usage: node scripts/ct-port-spotlight.mjs --ds <the Celestial Table design-system dir>
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { JSDOM } = require('jsdom')
const ROOT = process.cwd()
const dsArg = process.argv.indexOf('--ds')
if (dsArg < 0 || !process.argv[dsArg + 1]) { console.error('usage: node scripts/ct-port-spotlight.mjs --ds <dir>'); process.exit(1) }
const DS = process.argv[dsArg + 1]

const BLOBS = {
  '12f5a717c42d391f609bf34b7e687d1b': 'logos/celestial-table-badge-open.svg', '17baf6abbb522ef8ed0e6a357c9b7586': 'logos/celestial-table-badge-open-night.svg',
  '82387da81967c957d90dbffe9ca3c72a': 'photos/solstice-table.jpg', 'e9513535f3f3a6d79d628b0a7c186aa7': 'photos/moon-table.jpg',
  '0648a8b957913497de32d22bfdb032bb': 'photos/spring-garden.jpg', 'dbf7b0528e4016665cdc10335694f4d2': 'photos/summer-sunset.jpg',
  '34dc5aa657de1fa56d6b5ff86bc64004': 'photos/autumn-laughter.jpg', 'd6a75e230ca66c3d3f70f5e3088bd6b8': 'photos/bread-pass.jpg',
  '537a5543220aa63390c367d897985cf7': 'photos/candles-table.jpg', '30d0df728795ab8a9930b83b1cc37ff5': 'photos/conversation-table.jpg',
  '33334ecf986e4d57d5b2bd51e3069bb5': 'photos/place-card.jpg', '5d5ff65152ef167c8d3fc4948a5ec322': 'photos/under-the-stars.jpg',
}
const assets = (s) => s.replace(/\/_blob\/([0-9a-f]{32})/g, (m, id) => {
  if (!BLOBS[id]) throw new Error(`unmapped export asset ${id}`)
  return `/sites/celestial-table/${BLOBS[id]}`
})

const bundle = readFileSync(join(DS, 'components/bundle.js'), 'utf8')
const pure = bundle.slice(bundle.indexOf('  var ICONS = '), bundle.indexOf('  function setText('))
const kit = new Function(`${pure.replace(/var spriteDone = false;[\s\S]*?\n {2}function icon/, '  function icon')}; return { icon: icon };`)()

const doc = new JSDOM(assets(readFileSync(join(DS, 'components/Spotlight/preview.html'), 'utf8'))).window.document
for (const el of [...doc.querySelectorAll('[data-icon]')]) if (!el.firstChild) el.innerHTML = kit.icon(el.getAttribute('data-icon'), el.getAttribute('data-label'))
const words = (el) => el.textContent.replace(/\s+/g, ' ').trim()

const DOORS = [
  [/^save (a|my) seat/i, 'seat'], [/^winter solstice/i, 'seat'], [/^the twelve feasts|^feasts$/i, 'feasts'], [/^join the year/i, 'join'],
  [/^host a table/i, 'host'], [/^moon notes|^notes$/i, 'notes'], [/^the evening/i, 'evening'], [/^questions/i, 'questions'], [/^seat$/i, 'seat'], [/^home$/i, 'home'],
]
const door = (el) => { const t = words(el); for (const [re, d] of DOORS) if (re.test(t)) return d; throw new Error(`no door for "${t}"`) }

const LOOKS = { Stack: 'stack', 'Card wall': 'card-wall', Story: 'story', 'Calendar first': 'calendar-first', 'Shop front': 'shop-front', Profile: 'profile' }
const out = {}
let ROW = ''
function field(s, from, to) {
  const n = s.split(from).length - 1
  if (n < 1) throw new Error(`field ${to}: ${JSON.stringify(from).slice(0, 70)} not found`)
  return s.split(from).join(to)
}
for (const fig of doc.querySelectorAll('figure.ct-spf')) {
  const name = fig.querySelector('figcaption').childNodes[0].textContent.trim()
  const look = LOOKS[name]
  if (!look) throw new Error(`unknown look ${name}`)
  const sp = fig.querySelector('.ct-sp')
  for (const a of sp.querySelectorAll('a[href="#"]')) a.setAttribute('href', `ct:${door(a)}`)
  // The tab bar: each label opens its door; Home stays the page you are on.
  for (const s of [...sp.querySelectorAll('.ct-sp__nav > span')]) {
    // The export styles the label span itself, so the link wraps it and the span keeps its marks.
    const a = doc.createElement('a')
    a.setAttribute('href', `ct:${door(s)}`)
    a.setAttribute('style', 'display:contents')
    s.replaceWith(a)
    a.appendChild(s)
  }
  if (look === 'calendar-first') {
    const list = sp.querySelector('.ct-sp__cal')
    const first = list.querySelector('li')
    ROW = first.outerHTML
    ROW = field(ROW, 'Dec<b>19</b>Sat', '§MON§<b>§DAY§</b>§DOW§')
    ROW = field(ROW, '<b>Winter Solstice</b>', '<a href="§HREF§"><b>§TITLE§</b></a>')
    ROW = field(ROW, '<small>Encinitas · 7 of 12 seats taken</small>', '<small>§WHERE§</small>')
    list.innerHTML = '<!--ct:spcal-->'
  }
  sp.removeAttribute('data-season-auto')
  // The look wears the season of the next feast, as the export's hydrate set it (data-season-auto).
  sp.setAttribute('data-season', '§season§')
  let html = sp.outerHTML
  if (look === 'stack') html = field(html, '<small>Winter Solstice · Sat, Dec 19</small>', '<small>§name§ · §date§</small>')
  if (look === 'card-wall') html = field(html, '<span>Winter Solstice<small>Sat, Dec 19</small></span>', '<span>§name§<small>§date§</small></span>')
  if (look === 'story') {
    html = field(html, 'Next at the table · 9 days', 'Next at the table§when§')
    html = field(html, '<h2>Winter <em>Solstice</em></h2>', '<h2>§nameA§ <em>§nameB§</em></h2>')
    html = field(html, '<p>The longest night of the year is a good night not to be alone.</p>', '<p>§lead§</p>')
    html = field(html, 'Sat, Dec 19</li>', '§date§</li>')
    html = field(html, 'Encinitas</li>', '§place§</li>')
    html = field(html, 'src="/sites/celestial-table/photos/solstice-table.jpg"', 'src="§photo§"')
  }
  if (/href="#"|_blob/.test(html)) throw new Error(`${look} still carries an unported link or asset`)
  out[look] = html.replace(/\n\s*/g, '\n').trim()
}
// Shop front draws Stack: the export's shop is a sample shop.
out['shop-front'] = out.stack

writeFileSync(join(ROOT, 'components/spotlight/celestial-table-spotlight-kit.ts'), `// GENERATED by scripts/ct-port-spotlight.mjs from The Celestial Table design export's Spotlight template. Do not edit by hand:
// re-run the port. A plain module (never 'use client'). Links read \`ct:<door>\` and the next feast's words \`§field§\`;
// components/spotlight/celestial-table-kit-layouts.tsx resolves them and fills Calendar first's <!--ct:spcal--> with CT_SPOTLIGHT_ROW,
// one per real feast.

export const CT_SPOTLIGHT: Record<'stack' | 'card-wall' | 'story' | 'calendar-first' | 'shop-front' | 'profile', string> = ${JSON.stringify(out, null, 1)}

export const CT_SPOTLIGHT_ROW = ${JSON.stringify(ROW)}
`)
console.log(Object.entries(out).map(([k, v]) => `${k} ${v.length}`).join(', '))
