#!/usr/bin/env node
// FIXTURE RENDER, step 2 for the Kit Overview pictures (BLD-214A): screenshot each <dir>/kit-overview-<state>-<register>.html
// at 1440 and 390 wide, full page, into <shots dir>. Serves <dir> with /brand, /sites, /themes from public/ and /fonts from
// app/fonts. Each frame is sized here with the sums components/admin/theme-studio/kit-overview-frame.tsx uses: drawn at
// min(1, column / frame width), as tall as its document, cut at its crop.
// Usage: node scripts/render/new-world-kit-overview-shots.mjs <dir> <shots dir>
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'

const [dir, shots] = process.argv.slice(2)
if (!dir || !shots) {
  console.error('usage: node scripts/render/new-world-kit-overview-shots.mjs <dir> <shots dir>')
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
writeFileSync(join(dir, 'fonts.css'),
  face('Unbounded', 'unbounded/unbounded.woff2', 'font-weight:200 900') + face('Hanken Grotesk', 'hanken-grotesk/hanken-grotesk.woff2', 'font-weight:100 900') +
  face('Instrument Serif', 'instrument-serif/instrument-serif-italic.woff2', 'font-style:italic') + face('Instrument Serif', 'instrument-serif/instrument-serif.woff2'))
mkdirSync(shots, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
for (const file of readdirSync(dir).filter((f) => /^kit-overview-.*\.html$/.test(f)).sort()) {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    await page.goto(`${base}/${file}`, { waitUntil: 'networkidle' })
    // Two passes: a frame's height changes the page, and fonts landing change a frame's height.
    for (let pass = 0; pass < 2; pass++) {
      await page.evaluate(async () => {
        await document.fonts.ready
        for (const box of document.querySelectorAll('[data-kit-overview-frame]')) {
          const frame = box.querySelector('iframe')
          const phone = Number(box.getAttribute('data-phone'))
          const width = phone && box.clientWidth <= 480 ? phone : Number(box.getAttribute('data-kit-overview-frame'))
          frame.setAttribute('width', String(width))
          const crop = Number(box.getAttribute('data-crop')) || Infinity
          await frame.contentDocument?.fonts.ready
          if (frame.contentDocument) { frame.contentDocument.documentElement.style.overflow = 'hidden'; frame.contentDocument.documentElement.style.scrollbarGutter = 'auto' }
          const height = Math.max(120, Math.ceil(frame.contentDocument?.body.scrollHeight ?? 120))
          const scale = Math.min(1, box.clientWidth / width)
          frame.setAttribute('height', String(height))
          frame.style.transform = `scale(${scale})`
          box.style.height = `${Math.min(height * scale, crop)}px`
          box.setAttribute('data-scale', scale.toFixed(3))
        }
      })
      await page.waitForTimeout(300)
    }
    const name = `${file.replace(/\.html$/, '')}-${width}.png`
    await page.screenshot({ path: join(shots, name), fullPage: true })
    console.log(`wrote ${join(shots, name)}`)
    await page.close()
  }
}
await browser.close()
server.close()
