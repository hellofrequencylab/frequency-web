#!/usr/bin/env node
// FIXTURE RENDER, last step for Celestial's card on the /themes showcase (kit-showcase, LIVE-4343): screenshot celestial-home-<accent>.html
// (scripts/render/celestial-site.render.tsx with CL_SEASON, saved per accent) and celestial-{spot,email}-<accent>.html
// (scripts/render/celestial-showcase.render.tsx) at the showcase's sizes (site 1280x800, spot 741x1649, email 900x2250) into
// public/themes-index/s/themes/celestial/shots/<accent>-{site,spot,email}.webp, with the .sm.webp phone copies. Serves <dir> with
// public/ behind it, like travel-showcase-shots.mjs. Usage: node scripts/render/celestial-showcase-shots.mjs <dir>
import { createServer } from 'node:http'
import { mkdirSync, readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { createRequire } from 'node:module'
import sharp from 'sharp'
import { smallCopy } from './theme-showcase-small.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const dir = process.argv[2]
if (!dir) {
  console.error('usage: node scripts/render/celestial-showcase-shots.mjs <dir>')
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
const out = 'public/themes-index/s/themes/celestial/shots'
mkdirSync(out, { recursive: true })
const SHOTS = {
  site: { file: 'celestial-home', width: 1280, height: 800, scale: 1, out: [1280, 800] },
  spot: { file: 'celestial-spot', width: 390, height: 868, scale: 1.9, out: [741, 1649] },
  email: { file: 'celestial-email', width: 900, height: 2250, scale: 1, out: [900, 2250] },
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--hide-scrollbars'] })
for (const accent of ['gilt', 'spring', 'summer', 'autumn', 'winter']) {
  for (const [name, s] of Object.entries(SHOTS)) {
    const page = await browser.newPage({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.scale, reducedMotion: 'reduce' })
    await page.goto(`${base}/${s.file}-${accent}.html`, { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(600)
    const png = await page.screenshot({ clip: { x: 0, y: 0, width: s.width, height: s.height } })
    const file = `${out}/${accent}-${name}.webp`
    await sharp(png).resize(s.out[0], s.out[1], { fit: 'cover', position: 'top' }).webp({ quality: 78 }).toFile(file)
    await smallCopy(file)
    console.log(file)
    await page.close()
  }
}
await browser.close()
server.close()
