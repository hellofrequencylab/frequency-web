#!/usr/bin/env node
// FIXTURE RENDER, last step for Alloy's pictures (LIVE-4293). Screenshots the pages scripts/render/alloy-showcase.render.tsx and
// scripts/render/alloy-space.render.tsx wrote into <dir>, serving <dir> with public/ (and app/fonts) behind it:
//   · the /themes showcase card, per metal: public/themes-index/s/themes/alloy/shots/<metal>-{site,spot,email}.webp (+ .sm.webp)
//     at the showcase's sizes (site 1280x800, spot 741x1649, email 900x2250);
//   · the theme page, in Copper: public/brand/theme-pages/alloy/{site,spot,email,spacedesk}.jpg (Day) and night/ (Night).
// Usage: node scripts/render/alloy-showcase-shots.mjs <dir>
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { createRequire } from 'node:module'
import sharp from 'sharp'
import { smallCopy } from './theme-showcase-small.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const dir = process.argv[2]
if (!dir) {
  console.error('usage: node scripts/render/alloy-showcase-shots.mjs <dir>')
  process.exit(2)
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  const file = /^\/(brand|sites|themes)\//.test(path) ? join('public', path) : path.startsWith('/fonts/') ? join('app', path) : join(dir, path)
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
writeFileSync(join(dir, 'fonts.css'), '@font-face{font-family:Lexend;src:url(/fonts/lexend/lexend.woff2) format("woff2");font-weight:100 900}')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--hide-scrollbars'] })

async function shot(file, { width, height, scale }, size) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: 'reduce' })
  await page.goto(`${base}/${file}`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(500)
  const png = await page.screenshot({ clip: { x: 0, y: 0, width, height } })
  await page.close()
  return sharp(png).resize(size[0], size[1], { fit: 'cover', position: 'top' })
}

const gallery = 'public/themes-index/s/themes/alloy/shots'
mkdirSync(gallery, { recursive: true })
const CARD = {
  site: { file: 'alloy-home', width: 1280, height: 800, scale: 1, out: [1280, 800] },
  spot: { file: 'alloy-spot', width: 390, height: 868, scale: 1.9, out: [741, 1649] },
  email: { file: 'alloy-email', width: 900, height: 2250, scale: 1, out: [900, 2250] },
}
for (const metal of ['copper', 'brass', 'steel']) {
  for (const [name, s] of Object.entries(CARD)) {
    const file = `${gallery}/${metal}-${name}.webp`
    await (await shot(`${s.file}-${metal}.html`, s, s.out)).webp({ quality: 78 }).toFile(file)
    await smallCopy(file)
    console.log(file)
  }
}

// The theme page (lib/themes/theme-feature-data.ts): Day at the root, Night in night/, the Space page once (it keeps Frequency's
// frame in both registers), at THEME_FEATURE_SURFACES' sizes.
const page = 'public/brand/theme-pages/alloy'
mkdirSync(`${page}/night`, { recursive: true })
const SURFACES = {
  site: { file: 'alloy-home', width: 1280, height: 800, scale: 1, out: [1280, 800] },
  spot: { file: 'alloy-spot', width: 390, height: 844, scale: 2, out: [780, 1688] },
  email: { file: 'alloy-email', width: 900, height: 760, scale: 1, out: [900, 760] },
}
for (const [night, tail] of [[false, '-day'], [true, '']]) {
  for (const [name, s] of Object.entries(SURFACES)) {
    const file = `${page}/${night ? 'night/' : ''}${name}.jpg`
    await (await shot(`${s.file}-copper${tail}.html`, s, s.out)).jpeg({ quality: 82 }).toFile(file)
    console.log(file)
  }
}
await (await shot('alloy-spacedesk.html', { width: 1280, height: 770, scale: 1 }, [1280, 770])).jpeg({ quality: 82 }).toFile(`${page}/spacedesk.jpg`)
console.log(`${page}/spacedesk.jpg`)
await browser.close()
server.close()
