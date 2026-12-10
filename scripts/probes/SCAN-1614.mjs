// SCAN-1614: every published member website on its own host shares a designed card, not a raw cover photo.
// Before: only Menswork websites had a card; every other site's pages named the Space cover (any size, no
// name on it) or the logo, and /opengraph-image on its host 404'd.
import { readFileSync, existsSync } from 'node:fs'
const rd = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []
const route = rd('app/hosted/[host]/opengraph-image/route.tsx')
if (!/<WebsiteCard/.test(route)) bad.push('the website host draws no card for a non-Menswork site')
if (/\|\|\s*!menswork\)\s*\{\s*return new Response\('Not found'/.test(route)) bad.push('a non-Menswork site still 404s on its card')
const card = rd('lib/og/website-card.tsx')
if (!card) bad.push('no website card module')
if (/site-mark|siteMarkDataUrl|frequency/i.test(card.replace(/^\/\/.*$/gm, ''))) bad.push('the website card carries Frequency branding')
const page = rd('components/sites/site-page.tsx')
if (!/const card = \/\^https:/.test(page)) bad.push('website pages name the card only for Menswork sites')
if (bad.length) { console.error('SCAN-1614: ' + bad.join('; ')); process.exit(1) }
console.log('SCAN-1614: every published website on its own host shares its own designed card')
