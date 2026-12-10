// LIVE-3398: Meld's real photos ship as webp and fill the first two frames of the website's "Real rooms, real work." galleries.
import { existsSync, readFileSync } from 'node:fs'
const bad = []
for (const f of ['photo-kitchen', 'photo-writing', 'photo-kitchen-wide']) {
  const p = `public/programs/meld/${f}.webp`
  if (!existsSync(p)) { bad.push(`${f}.webp missing`); continue }
  const b = readFileSync(p)
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') bad.push(`${f}.webp is not webp`)
  if (b.length > 200_000) bad.push(`${f}.webp is over 200 KB`)
}
const pages = readFileSync('components/sites/meld-pages.ts', 'utf8')
for (const f of ['photo-kitchen.webp', 'photo-writing.webp']) {
  const n = pages.split(`/programs/meld/${f}`).length - 1
  if (n < 2) bad.push(`${f} is in ${n} gallery, want Home and About`)
}
if (bad.length) { console.error(`LIVE-3398: ${bad.join('; ')}`); process.exit(1) }
console.log('LIVE-3398: Meld photos in place')
