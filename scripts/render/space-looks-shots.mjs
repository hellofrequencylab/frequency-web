#!/usr/bin/env node
// FIXTURE RENDER, step 2 for the Space page looks (ADR-2019): screenshot each <dir>/look-*.html at 390, 1280, 1440,
// 1920 and 2000 wide and picker.html at 420, serving /brand from public/ and /fonts from app/fonts.
// Usage: node scripts/render/space-looks-shots.mjs <dir> <shots dir>
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'

const [dir, shots] = process.argv.slice(2)
if (!dir || !shots) {
  console.error('usage: node scripts/render/space-looks-shots.mjs <dir> <shots dir>')
  process.exit(2)
}
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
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
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}`
const face = (family, file, extra = '') => `@font-face{font-family:"${family}";src:url(/fonts/${file}) format("woff2");${extra}}`
writeFileSync(
  join(dir, 'fonts.css'),
  face('Unbounded', 'unbounded/unbounded.woff2', 'font-weight:200 900') +
    face('Hanken Grotesk', 'hanken-grotesk/hanken-grotesk.woff2', 'font-weight:100 900') +
    face('Instrument Serif', 'instrument-serif/instrument-serif-italic.woff2', 'font-style:italic') +
    face('Instrument Serif', 'instrument-serif/instrument-serif.woff2') +
    face('Fraunces', 'fraunces/fraunces.woff2', 'font-weight:100 900') +
    face('Playfair Display', 'playfair-display/playfair-display.woff2', 'font-weight:400 900') +
    face('Sofia Sans Extra Condensed', 'sofia-sans-extra-condensed/sofia-sans-extra-condensed.woff2', 'font-weight:1 1000') +
    face('Nunito', 'nunito/nunito.woff2', 'font-weight:200 1000') +
    face('PT Serif', 'pt-serif/pt-serif-400.woff2', 'font-weight:400') +
    face('PT Serif', 'pt-serif/pt-serif-700.woff2', 'font-weight:700') +
    face('Barlow', 'barlow/barlow-400.woff2', 'font-weight:400') +
    face('Barlow', 'barlow/barlow-600.woff2', 'font-weight:600'),
)
mkdirSync(shots, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
for (const file of readdirSync(dir).filter((f) => /^(look-.*|picker)\.html$/.test(f)).sort()) {
  const widths = file === 'picker.html' ? [420] : (process.env.WIDTHS ?? '390,1280,1440,1920,2000').split(',').map(Number)
  for (const width of widths) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    await page.goto(`${base}/${file}`, { waitUntil: 'networkidle' })
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)))
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(shots, `${file.replace('.html', '')}-${width}.png`), fullPage: true })
    await page.close()
  }
}
await browser.close()
server.close()
console.log(`wrote shots to ${shots}`)
