#!/usr/bin/env node
// FIXTURE RENDER, step 3 for the Travel kit (LIVE-3234): serve the rendered pages with public/ behind them (the photos load from
// /sites/travel/...) and screenshot them full-page at the five widths the design export previews (390, 1280, 1440, 1920, 2000).
// Usage: node scripts/render/travel-site-shots.mjs <render-out-dir> <shots-dir>
//   Day: Home, Trip and Contact at every width. Night (pages rendered with REGISTER=night): Home at 390 and 1440.
// A third argument serves another folder instead (the design export, to shoot its own templates the same way):
//   node scripts/render/travel-site-shots.mjs <export-dir> <shots-dir> templates/website/Home.html,templates/website/Trip.html
import { createServer } from 'node:http'
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve } from 'node:path'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const [root, shots, extra] = process.argv.slice(2)
if (!root || !shots) {
  console.error('usage: node scripts/render/travel-site-shots.mjs <render-out-dir> <shots-dir> [page.html,...]')
  process.exit(2)
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json' }
const roots = [resolve(root), resolve('public')]
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  const file = roots.map((r) => join(r, path)).find((f) => f.startsWith(roots[0]) || f.startsWith(roots[1]) ? existsSync(f) && statSync(f).isFile() : false)
  if (!file) {
    res.writeHead(404).end()
    return
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
  createReadStream(file).pipe(res)
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const base = `http://127.0.0.1:${server.address().port}`
const WIDTHS = [390, 1280, 1440, 1920, 2000]
const jobs = extra
  ? extra.split(',').flatMap((p) => WIDTHS.map((width) => ({ url: `${base}/${p}`, name: `export-${p.split('/').pop().replace(/\.html$/, '').toLowerCase()}-${width}`, width, night: false })))
  : [
      ...['home', 'trip', 'ask'].flatMap((slug) => WIDTHS.map((width) => ({ url: `${base}/travel-${slug}.html`, name: `travel-${slug === 'ask' ? 'contact' : slug}-day-${width}`, width, night: false }))),
      ...[390, 1440].map((width) => ({ url: `${base}/travel-home-night.html`, name: `travel-home-night-${width}`, width, night: true })),
    ]
mkdirSync(shots, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--hide-scrollbars'] })
for (const job of jobs) {
  const page = await browser.newPage({ viewport: { width: job.width, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
  const failed = []
  page.on('requestfailed', (r) => failed.push(r.url()))
  await page.goto(job.url, { waitUntil: 'load' })
  // The app reserves a scrollbar gutter on <html>; a headless shot would draw it as an empty 15px strip no phone shows.
  await page.addStyleTag({ content: 'html{scrollbar-gutter:auto!important}' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(500)
  const info = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - window.innerWidth, fonts: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family).filter((v, i, a) => a.indexOf(v) === i) }))
  await page.screenshot({ path: join(shots, `${job.name}.png`), fullPage: true })
  console.log(`${job.name}.png  overflow ${info.overflow}px  fonts ${info.fonts.join(', ') || 'none loaded'}${failed.length ? `  failed ${failed.length}: ${failed.slice(0, 3).join(' ')}` : ''}`)
  await page.close()
}
await browser.close()
server.close()
