// LIVE-4477: the Co-Work card on /themes looks finished. Its email picture is a full new-gathering letter (when, where, what to
// bring, seats and a line from the host) instead of one short panel on an empty page, and its website picture is taken at 1x so
// the hero fills the laptop frame. The event email honours a Space's own rows and quote for real sends too.
import { readFileSync, existsSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = []
const email = read('lib/theme/cowork-kit-email.ts')
if (!/case 'event': return \{[^\n]*rows: rows\(\[\]\)[^\n]*quote: f\.quote/.test(email)) fail.push('the event email drops its rows and quote')
const render = read('scripts/render/cowork-showcase.render.tsx')
if (!/coworkKitEmail\('event'[^\n]*rows: \[\{ label: 'When'/.test(render)) fail.push('the gallery email sample has no when, where and bring rows')
const shots = read('scripts/render/cowork-showcase-shots.mjs')
if (!/site: \{ file: 'cowork-home', width: 1280, height: 800, scale: 1, zoom: 1, /.test(shots)) fail.push('the website picture is not taken at 1x')
for (const a of ['clay', 'sea', 'sun']) for (const s of ['site', 'email']) if (!existsSync(`public/themes-index/s/themes/cowork/shots/${a}-${s}.webp`)) fail.push(`no ${a} ${s} picture`)
if (fail.length) {
  console.error(fail.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-4477: the Co-Work gallery card shows a full email and a website that fills its frame')
