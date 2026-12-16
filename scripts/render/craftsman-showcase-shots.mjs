#!/usr/bin/env node
// FIXTURE RENDER, last step for Craftsman's card on the /themes showcase (kit-showcase, LIVE-4334): screenshot the same pages the
// Craftsman theme page uses (scripts/render/craftsman-theme-page.render.tsx, run into <dir> first with CR_ACCENT set) at the
// showcase's sizes (site 1280x800, spot 741x1649, email 900x2250) into public/themes-index/s/themes/craftsman/shots/<accent>-*.webp,
// with the .sm.webp phone copies. Serves <dir> with public/ behind it and /fonts from app/fonts, like travel-showcase-shots.mjs.
// Usage: node scripts/render/craftsman-showcase-shots.mjs <dir> [accent id, default walnut] (render <dir> with CR_ACCENT set to the same id)
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { createRequire } from 'node:module'
import sharp from 'sharp'
import { smallCopy } from './theme-showcase-small.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const dir = process.argv[2]
const accentId = process.argv[3] || 'walnut'
if (!dir) {
  console.error('usage: node scripts/render/craftsman-showcase-shots.mjs <dir> [accent]')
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
writeFileSync(join(dir, 'fonts.css'), '@font-face{font-family:Unbounded;src:url(/fonts/unbounded/unbounded.woff2) format("woff2");font-weight:200 900}@font-face{font-family:"Hanken Grotesk";src:url(/fonts/hanken-grotesk/hanken-grotesk.woff2) format("woff2");font-weight:100 900}')
const out = 'public/themes-index/s/themes/craftsman/shots'
mkdirSync(out, { recursive: true })
// The website is the same short, wide window the theme page takes (1.25x, scaled back) as the Craftsman theme page takes.
const SHOTS = {
  site: { file: 'craftsman-home', width: 1280, height: 800, scale: 1, zoom: 1.25, out: [1280, 800] },
  spot: { file: 'craftsman-spot', width: 390, height: 868, scale: 1.9, zoom: 1, out: [741, 1649] },
  email: { file: 'craftsman-email', width: 900, height: 2250, scale: 1, zoom: 1, out: [900, 2250] },
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--hide-scrollbars'] })
for (const [name, s] of Object.entries(SHOTS)) {
  const page = await browser.newPage({ viewport: { width: Math.round(s.width * s.zoom), height: Math.round(s.height * s.zoom) }, deviceScaleFactor: s.scale / s.zoom, reducedMotion: 'reduce' })
  await page.goto(`${base}/${s.file}.html`, { waitUntil: 'load' })
  await page.addStyleTag({ content: 'html{scrollbar-gutter:auto!important}' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(600)
  const png = await page.screenshot({ fullPage: true, clip: { x: 0, y: 0, width: s.width * s.zoom, height: s.height * s.zoom } })
  const file = `${out}/${accentId}-${name}.webp`
  await sharp(png).resize(s.out[0], s.out[1], { fit: 'cover', position: 'top' }).webp({ quality: 78 }).toFile(file)
  await smallCopy(file)
  console.log(file)
  await page.close()
}
await browser.close()
server.close()
