// LIVE-4492: public/sites/alloy holds only the forge's art; the study's and the copper leftovers are gone.
import { readdirSync } from 'node:fs'

const WANT = { icons: 'black-gold.webp,gold.webp,rose-gold.webp,silver.webp', textures: 'iron.webp,workshop.webp' }
const fails = Object.entries(WANT).filter(([dir, files]) => readdirSync(`public/sites/alloy/${dir}`).sort().join() !== files).map(([dir]) => dir)
if (readdirSync('public/sites/alloy/samples').some((f) => f.endsWith('.svg'))) fails.push('samples')
if (fails.length) {
  console.error(`LIVE-4492 not done: old art left in ${fails.join(', ')}`)
  process.exit(1)
}
console.log("LIVE-4492: only the forge's art is shipped")
