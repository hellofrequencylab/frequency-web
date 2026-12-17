#!/usr/bin/env node
// FIXTURE RENDER, step 2 for the Temple website pictures on /themes/temple: screenshot <dir>/<profile>-site.html
// (temple-kit-site.render.tsx) at 1280x800 into public/themes/temple-kit/shots/<profile>-site.jpg. Serves <dir> over http with
// /sites and /brand from public/ and /fonts from app/fonts, writes the four Temple faces into <dir>/fonts.css, and refuses
// to write a picture with a broken image. Then writes the gallery's five Temple accent site shots (webp + .sm) from them.
// Usage: CHROMIUM_PATH=/opt/pw-browsers/chromium node scripts/render/temple-kit-site-shots.mjs <dir>
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'

const dir = process.argv[2]
if (!dir) {
  console.error('usage: node scripts/render/temple-kit-site-shots.mjs <dir>')
  process.exit(2)
}
const face = (fam, file, extra = '') => `@font-face{font-family:'${fam}';src:url(/fonts/temple/${file}) format('woff2');${extra}}`
writeFileSync(
  join(dir, 'fonts.css'),
  face('Branch', 'branch.woff2', 'font-weight:400') +
    face('Marcellus', 'marcellus.woff2', 'font-weight:400') +
    face('Jost', 'jost.woff2', 'font-weight:100 900') +
    face('Cormorant Garamond', 'cormorant-garamond-italic.woff2', 'font-style:italic;font-weight:300 700') +
    ":root{--font-tp-branch:'Branch';--font-tp-marcellus:'Marcellus';--font-tp-jost:'Jost';--font-tp-cormorant:'Cormorant Garamond'}",
)
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  const file = /^\/(brand|sites)\//.test(path) ? join('public', path) : path.startsWith('/fonts/') ? join('app', path) : join(dir, path)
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
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const pages = readdirSync(dir).filter((n) => n.endsWith('-site.html'))
for (const name of pages) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
  await page.goto(`${base}/${name}`, { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(400)
  const broken = await page.evaluate(() => [...document.images].filter((i) => i.getBoundingClientRect().top < 800 && i.complete && i.naturalWidth === 0).map((i) => i.src))
  if (broken.length) throw new Error(`${name}: broken picture ${broken.join(', ')}`)
  await page.screenshot({ path: `public/themes/temple-kit/shots/${name.replace('.html', '.jpg')}`, type: 'jpeg', quality: 82 })
  await page.close()
}
await browser.close()
server.close()
// The /themes gallery's five Temple accents are five of these profiles: same picture, as its webp pair.
const GALLERY = 'public/themes-index/s/themes/temple-kit/shots'
for (const id of ['general', 'coaches', 'studios', 'hosts', 'markets']) {
  const src = `public/themes/temple-kit/shots/${id}-site.jpg`
  await sharp(src).webp({ quality: 80 }).toFile(`${GALLERY}/${id}-site.webp`)
  await sharp(src).resize(640, 400).webp({ quality: 70 }).toFile(`${GALLERY}/${id}-site.sm.webp`)
}
console.log(`wrote ${pages.length} Temple website pictures and the five gallery site shots`)
