#!/usr/bin/env node
// FIXTURE RENDER, last step for the Celestial theme page pictures (LIVE-4345): screenshot <dir>/celestial-home.html (1280x800), celestial-spot.html
// (390x844 at 2x), celestial-spacedesk.html (1280x770) and celestial-email.html (900x760), and their -night twins, into
// public/brand/theme-pages/celestial/{site,spot,spacedesk,email}.jpg and public/brand/theme-pages/celestial/night/. Serves <dir> with
// public/ behind it (photos load from /sites/celestial-table/...) and /fonts from app/fonts, the way theme-pages-shots.mjs does.
// Usage: node scripts/render/celestial-theme-page-shots.mjs <dir>
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const dir = process.argv[2]
if (!dir) {
  console.error('usage: node scripts/render/celestial-theme-page-shots.mjs <dir>')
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
// The member shell's own faces (the Space picture); the Celestial faces come from the pages' own CT_FACES.
writeFileSync(join(dir, 'fonts.css'), '@font-face{font-family:Unbounded;src:url(/fonts/unbounded/unbounded.woff2) format("woff2");font-weight:200 900}@font-face{font-family:"Hanken Grotesk";src:url(/fonts/hanken-grotesk/hanken-grotesk.woff2) format("woff2");font-weight:100 900}@font-face{font-family:"Instrument Serif";src:url(/fonts/instrument-serif/instrument-serif-italic.woff2) format("woff2");font-style:italic}')
const SHOTS = { site: { file: 'celestial-home', width: 1280, height: 800, scale: 1, zoom: 1.25, window: 620 }, spot: { file: 'celestial-spot', width: 390, height: 844, scale: 2 }, spacedesk: { file: 'celestial-spacedesk', width: 1280, height: 770, scale: 1 }, email: { file: 'celestial-email', width: 900, height: 760, scale: 1 } }
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--hide-scrollbars'] })
for (const night of [false, true]) {
  const outDir = night ? 'public/brand/theme-pages/celestial/night' : 'public/brand/theme-pages/celestial'
  mkdirSync(outDir, { recursive: true })
  for (const [name, { file, width, height, scale, zoom = 1, window }] of Object.entries(SHOTS)) {
    // The Space page keeps Frequency's frame in both registers, so it has one picture.
    if (night && name === 'spacedesk') continue
    // The Spotlight is parchment in both registers: the Night picture is the same render.
    const night_ = night && name !== 'spot'
    // The Website picture is a short, wide window taken at 1.25x and scaled back, so the hero photo AND the first paper (or dusk)
    // band under it sit in one frame: the hero alone is the same photo in Day and in Night.
    const page = await browser.newPage({ viewport: { width: width * zoom, height: window ?? height }, deviceScaleFactor: scale / zoom, reducedMotion: 'reduce' })
    const failed = []
    page.on('requestfailed', (r) => failed.push(r.url()))
    await page.goto(`${base}/${file}${night_ ? '-night' : ''}.html`, { waitUntil: 'load' })
    await page.addStyleTag({ content: 'html{scrollbar-gutter:auto!important}' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${outDir}/${name}.jpg`, type: 'jpeg', quality: 82, fullPage: true, clip: { x: 0, y: 0, width: width * zoom, height: height * zoom } })
    console.log(`${outDir}/${name}.jpg${failed.length ? `  failed ${failed.length}: ${failed.slice(0, 3).join(' ')}` : ''}`)
    await page.close()
  }
}
await browser.close()
server.close()
