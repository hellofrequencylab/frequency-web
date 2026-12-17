// LIVE-4489 (owner 2026-12-17: the drawn Boutique pictures "look shitty"): Boutique wears real free-licence photographs, not drawn
// art, and none is Shear Karma's or a client's. The kit names the salon and spa pictures, the share portrait is no longer Shear's
// smiling woman, and the theme page pictures are rendered at 2x so the text in them is crisp.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const fails = []
const md5 = (f) => createHash('md5').update(readFileSync(f)).digest('hex')
const shear = new Set([...readdirSync('public/sites/shear/photos').map((f) => md5(`public/sites/shear/photos/${f}`)), ...(existsSync('public/sites/shear/og') ? readdirSync('public/sites/shear/og').map((f) => md5(`public/sites/shear/og/${f}`)) : [])])
for (const f of ['salon-hair', 'hot-stones', 'linen-arch-light', 'sage-sprig', 'leaf-blades']) {
  const p = `public/sites/boutique/photos/${f}.webp`
  if (!existsSync(p)) fails.push(`missing ${p}`)
  else if (shear.has(md5(p))) fails.push(`${p} is a Shear Karma photograph`)
}
// The drawn art was flat colour fields; a photograph keeps fine detail. The old drawn hero hashed to this value.
if (existsSync('public/sites/boutique/photos/linen-arch-light.webp') && md5('public/sites/boutique/photos/linen-arch-light.webp') === 'e10c3ef195483a78008f961d75fbe033') fails.push('the hero is still the drawn picture')
if (md5('public/sites/boutique/og/portrait.jpg') === '91cd86117b617427152fb15bc83e1366') fails.push('the share portrait is still the old portrait')
const kit = readFileSync('lib/sites/kits/boutique-site.ts', 'utf8')
if (!/PHOTO\('salon-hair'\)/.test(kit) || !/PHOTO\('hot-stones'\)/.test(kit) || !/unsplash/i.test(kit)) fails.push('the kit does not use and credit its photographs')
if (/olive|linen wall|sage plaster/i.test(kit.replace(/^\/\/.*$/gm, ''))) fails.push('the kit still describes the drawn pictures')
const sizeOf = (f) => { const b = readFileSync(f); let i = 2; while (i < b.length) { const m = b[i + 1]; const len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + len } return [0, 0] }
for (const [f, w] of [['site', 2560], ['spacedesk', 2560], ['email', 1800], ['night/site', 2560]]) {
  const [width] = sizeOf(`public/brand/theme-pages/boutique/${f}.jpg`)
  if (width < w) fails.push(`theme page ${f} picture is ${width}px wide, not 2x (${w})`)
}
if (fails.length) {
  console.error('LIVE-4489 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4489: Boutique wears free-licence photographs (none Shear’s), credited in the kit, with 2x theme page pictures')
