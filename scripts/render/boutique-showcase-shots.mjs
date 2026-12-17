#!/usr/bin/env node
// FIXTURE RENDER, last step for Boutique's pictures (LIVE-4282). Screenshots the pages scripts/render/boutique-site.render.tsx
// (boutique-home[-clay|-forest].html) and scripts/render/boutique-showcase.render.tsx (boutique-{spot,email,space}.html) wrote, into:
//   · public/themes-index/s/themes/boutique/shots/<accent>-{site,spot,email}.webp (+ .sm.webp), the /themes showcase card;
//   · public/themes/boutique/{kit,website,spotlight,email,space}.webp, the slots of /themes/boutique (lib/themes/library.ts
//     THEME_ASSET_SLOTS sizes), the kit picture composed from the three surfaces on the theme's own linen.
// Serves <dir> with public/ behind it, like celestial-showcase-shots.mjs. Usage: node scripts/render/boutique-showcase-shots.mjs <dir>
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { createRequire } from 'node:module'
import sharp from 'sharp'
import { smallCopy } from './theme-showcase-small.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const dir = process.argv[2]
if (!dir) {
  console.error('usage: node scripts/render/boutique-showcase-shots.mjs <dir>')
  process.exit(2)
}
const face = (family, file, extra = '') => `@font-face{font-family:"${family}";src:url(/fonts/${file}) format("woff2");${extra}}`
writeFileSync(join(dir, 'fonts.css'), face('Unbounded', 'unbounded/unbounded.woff2', 'font-weight:200 900') + face('Hanken Grotesk', 'hanken-grotesk/hanken-grotesk.woff2', 'font-weight:100 900') + face('Lexend', 'lexend/lexend.woff2', 'font-weight:100 900'))
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  const file = /^\/(brand|sites|themes|images)\//.test(path) ? join('public', path) : path.startsWith('/fonts/') ? join('app', path) : join(dir, path)
  let body
  try {
    body = readFileSync(file)
  } catch {
    res.writeHead(404).end()
    return
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body)
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const base = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--hide-scrollbars'] })

async function shot(file, width, height, scale) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: 'reduce' })
  await page.goto(`${base}/${file}.html`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(800)
  const png = await page.screenshot({ clip: { x: 0, y: 0, width, height } })
  await page.close()
  return png
}
const webp = (png, w, h, file) => sharp(png).resize(w, h, { fit: 'cover', position: 'top' }).webp({ quality: 80 }).toFile(file)

// The showcase card: one set per accent family. Spotlight and email do not change with the family (they wear the theme's own sage).
const SHOWCASE = 'public/themes-index/s/themes/boutique/shots'
mkdirSync(SHOWCASE, { recursive: true })
const spot = await shot('boutique-spot', 390, 868, 1.9)
const email = await shot('boutique-email', 900, 2250, 1)
for (const accent of ['sage', 'clay', 'forest']) {
  const site = await shot(accent === 'sage' ? 'boutique-home' : `boutique-home-${accent}`, 1280, 800, 1)
  for (const [name, png, size] of [['site', site, [1280, 800]], ['spot', spot, [741, 1649]], ['email', email, [900, 2250]]]) {
    const file = `${SHOWCASE}/${accent}-${name}.webp`
    await webp(png, size[0], size[1], file)
    await smallCopy(file)
    console.log(file)
  }
}

// The theme page slots, at the sizes lib/themes/library.ts names.
const SLOTS = 'public/themes/boutique'
mkdirSync(SLOTS, { recursive: true })
const website = await shot('boutique-home', 1600, 1000, 1.25)
const spotlight = await shot('boutique-spot', 390, 844, 3)
const mail = await shot('boutique-email', 600, 900, 2)
const space = await shot('boutique-space', 1600, 1000, 1.25)
await webp(website, 2000, 1250, `${SLOTS}/website.webp`)
await webp(spotlight, 1170, 2532, `${SLOTS}/spotlight.webp`)
await webp(mail, 1200, 1800, `${SLOTS}/email.webp`)
await webp(space, 2000, 1250, `${SLOTS}/space.webp`)

// The full kit in one frame: the website large, the email beside it and the Spotlight on a phone in front, on Boutique's linen.
const rounded = async (png, w, h, r) => {
  const mask = Buffer.from(`<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${r}" ry="${r}"/></svg>`)
  return sharp(png).resize(w, h, { fit: 'cover', position: 'top' }).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
}
const shadow = (w, h, r) => sharp(Buffer.from(`<svg width="${w + 120}" height="${h + 120}"><defs><filter id="b"><feGaussianBlur stdDeviation="26"/></filter></defs><rect x="60" y="78" width="${w}" height="${h}" rx="${r}" fill="rgba(43,48,38,.28)" filter="url(#b)"/></svg>`)).png().toBuffer()
const W = 2400
const H = 1800
const parts = [
  { png: website, w: 1720, h: 1075, r: 28, x: 90, y: 150 },
  { png: mail, w: 600, h: 900, r: 28, x: 1720, y: 470 },
  { png: spotlight, w: 500, h: 1082, r: 60, x: 1150, y: 640 },
]
const layers = []
for (const p of parts) {
  layers.push({ input: await shadow(p.w, p.h, p.r), left: p.x - 60, top: p.y - 60 })
  layers.push({ input: await rounded(p.png, p.w, p.h, p.r), left: p.x, top: p.y })
}
await sharp({ create: { width: W, height: H, channels: 3, background: '#efe9dd' } }).composite(layers).webp({ quality: 80 }).toFile(`${SLOTS}/kit.webp`)
for (const s of ['kit', 'website', 'spotlight', 'email', 'space']) console.log(`${SLOTS}/${s}.webp`)
await browser.close()
server.close()
