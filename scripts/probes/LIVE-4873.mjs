#!/usr/bin/env node
// LIVE-4873 (owner 2026-12-27: finish every design direction left half built; the Meld Season 2 kit + meldco.work).
// Pins the consequence: the Meld Program kit has every picture the handoff asked for (flyer with a PDF beside it,
// table card with a PDF, session post, lesson card) as served files drawn from art in the repo, the art keeps the
// Meld rules (no set time or length, no price, no em dash), and the meldco.work announcement no longer names a
// Season 2 start that has passed.
import { existsSync, readFileSync, statSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
for (const f of ['flyer.png', 'flyer.pdf', 'table-card.png', 'table-card.pdf', 'session-post.png', 'lesson-card.png']) {
  const p = `public/programs/meld/${f}`
  if (!existsSync(p) || statSync(p).size < 5000) bad.push(`${p} is missing`)
}
const renderer = read('scripts/meld-render-kit.mjs')
for (const name of ['flyer', 'table-card', 'session-post', 'lesson-card']) {
  const art = read(`scripts/meld-kit-art/${name}.html`)
  if (!art.includes('id="art"')) { bad.push(`no art for ${name} in scripts/meld-kit-art/`); continue }
  if (!renderer.includes(`name: '${name}'`)) bad.push(`scripts/meld-render-kit.mjs does not draw ${name}`)
  const words = art.replace(/<[^>]+>/g, ' ')
  if (/\b\d{1,2}(:\d\d)?\s?(am|pm)\b|\b\d+\s?(min|mins|minutes|hours?)\b/i.test(words)) bad.push(`${name} names a time or a length`)
  if (/\$\d/.test(words)) bad.push(`${name} names a price`)
  if (art.includes('\u2014')) bad.push(`${name} has an em dash`)
  if (/starts Dec 21/.test(words)) bad.push(`${name} still says Season 2 starts Dec 21`)
}
const table = read('scripts/meld-kit-art/table-card.html')
if (!/data-theme="print"/.test(table) || !/Ground rules/.test(table) || !/data-qr/.test(table)) bad.push('the table card is not the black and white card with the ground rules and a QR')
const pages = read('components/sites/meld-pages.ts')
const announce = (pages.match(/export const MELD_ANNOUNCE = (".*")/) || [])[1] || ''
if (!announce) bad.push('no meldco.work announcement')
else if (/starts Dec 21/.test(announce) || !/Season 2 runs Dec 21 to Mar 20/.test(announce)) bad.push('the meldco.work announcement does not name the season span')
if (!/Season 2 runs Dec 21 to Mar 20/.test(read('scripts/meld-port-pages.mjs'))) bad.push('the page port would put the old season line back')

if (bad.length) {
  console.error(`LIVE-4873 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-4873 ok: the Meld Season 2 kit is whole and meldco.work names the season span')
