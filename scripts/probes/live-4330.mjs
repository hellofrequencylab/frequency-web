// LIVE-4330: the Craftsman theme's own generic pictures (owner 2026-12-16: "duplicate themes with the full kit, available in the theme
// store"). Craftsman is the public twin of the private Aiden Tyack theme, so it may wear none of that client's photos, products or
// logo. Its art lives in public/sites/craftsman: nine workshop photos made for the theme, a stitched-tag mark and the forest band.
import { existsSync, readFileSync, statSync } from 'node:fs'

const DIR = 'public/sites/craftsman'
const PHOTOS = ['hands-stitching-a-strap', 'maker-in-the-forest', 'workshop-bench', 'belt-tan-brass-buckle', 'wallet-chestnut-bifold', 'cuffs-tan-and-brown', 'tote-waxed-canvas', 'journal-and-walnut-bowl', 'walk-through-the-redwoods']
const fails = []
for (const p of PHOTOS) {
  const f = `${DIR}/photos/${p}.webp`
  if (!existsSync(f)) fails.push(`missing ${f}`)
  else if (statSync(f).size < 20_000) fails.push(`${f} is too small to be a photo`)
}
if (!existsSync(`${DIR}/forest-silhouette.webp`)) fails.push('missing the forest band texture')
if (!existsSync(`${DIR}/mark.svg`)) fails.push('missing the stitched-tag mark')
else if (/aiden/i.test(readFileSync(`${DIR}/mark.svg`, 'utf8'))) fails.push('the mark names the private client')
if (fails.length) {
  console.error('LIVE-4330 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4330: the Craftsman pictures, mark and band are in place')
