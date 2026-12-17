#!/usr/bin/env node
// FIXTURE RENDER, last step for Co-Work's card on the /themes showcase (kit-showcase, LIVE-4287): screenshot the pages
// scripts/render/cowork-showcase.render.tsx wrote into <dir> at the showcase's sizes (site 1280x800, spot 741x1649, email 900x2250)
// into public/themes-index/s/themes/cowork/shots/<accent>-*.webp, with the .sm.webp phone copies. Serves <dir> with public/ behind
// it and /fonts from app/fonts. Usage: node scripts/render/cowork-showcase-shots.mjs <dir> <clay|sea|sun> (render <dir> with
// CW_ACCENT set to the same id first).
import { createServer } from 'node:http'
import { mkdirSync, readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { createRequire } from 'node:module'
import sharp from 'sharp'
import { smallCopy } from './theme-showcase-small.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const dir = process.argv[2]
const accentId = process.argv[3] || 'clay'
if (!dir) {
  console.error('usage: node scripts/render/cowork-showcase-shots.mjs <dir> <accent>')
  process.exit(2)
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  const file = /^\/(brand|sites|themes|programs)\//.test(path) ? join('public', path) : path.startsWith('/fonts/') ? join('app', path) : join(dir, path)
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
const out = 'public/themes-index/s/themes/cowork/shots'
mkdirSync(out, { recursive: true })
const SHOTS = {
  // The website at 1x (not the 1.25x other kits take): Co-Work's hero is a fixed-height band of paper with the headline and the
  // table drawing, so at 1x it fills the laptop frame and reads at gallery size instead of floating in empty paper.
  site: { file: 'cowork-home', width: 1280, height: 800, scale: 1, zoom: 1, out: [1280, 800] },
  spot: { file: 'cowork-spot', width: 390, height: 868, scale: 1.9, zoom: 1, out: [741, 1649] },
  email: { file: 'cowork-email', width: 900, height: 2250, scale: 1, zoom: 1, out: [900, 2250] },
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
