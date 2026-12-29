#!/usr/bin/env node
// MELD SEASON 2 KIT (LIVE-4873). Draws the Meld Program kit pictures from the art in scripts/meld-kit-art/, styled
// and filled by the Meld export's own tokens.css, bundle.css and bundle.js (logo, QR, icons, drawings), and writes
// them to public/programs/meld/:
//   flyer.png + flyer.pdf             US letter, black and white, QR and tear-off tabs (the export's Flyer)
//   table-card.png + table-card.pdf   5 by 7 inch, black and white: how a session goes and the ground rules
//   session-post.png                  1080 square, the join post a host shares (the export's SocialPost)
//   lesson-card.png                   1080 square, the lesson of the week to share after a session
// Copy follows the Meld rules: no set time or length, no price, no em dashes.
// Usage: node scripts/meld-render-kit.mjs --ds <unzipped 03-design-system dir>
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const dsArg = process.argv.indexOf('--ds')
if (dsArg < 0) { console.error('usage: node scripts/meld-render-kit.mjs --ds <dir>'); process.exit(1) }
const DS = process.argv[dsArg + 1]
const OUT = 'public/programs/meld'
const ART = 'scripts/meld-kit-art'

// name, CSS width, height, scale (2 for print sharpness, 1 for 1080 social squares), PDF beside it
const KIT = [
  { name: 'flyer', w: 816, h: 1056, scale: 2, pdf: true },
  { name: 'table-card', w: 480, h: 672, scale: 2, pdf: true },
  { name: 'session-post', w: 1080, h: 1080, scale: 1, pdf: false },
  { name: 'lesson-card', w: 1080, h: 1080, scale: 1, pdf: false },
]

// The export's drawings are blob addresses inside bundle.js; point them at the export's own files once bundle.js has
// hydrated (its own DOMContentLoaded listener is registered first, so it runs first).
const FIX_ILLUS = `document.addEventListener('DOMContentLoaded',function(){document.querySelectorAll('[data-illus]').forEach(function(el){var i=el.querySelector('img');if(i){i.loading='eager';i.src='assets/Illustrations/'+el.getAttribute('data-illus')+'.svg';}});});`

const tmp = mkdtempSync(join(tmpdir(), 'meld-kit-'))
const browser = await chromium.launch()
for (const k of KIT) {
  const body = readFileSync(join(ART, `${k.name}.html`), 'utf8')
  const page = `<!doctype html><html><head><meta charset="utf-8"><base href="file://${DS}/"><link rel="stylesheet" href="tokens.css"><link rel="stylesheet" href="components/bundle.css"><style>html,body{margin:0;background:#fff}</style></head><body>${body}<script src="components/bundle.js"></script><script>${FIX_ILLUS}</script></body></html>`
  const file = join(tmp, `${k.name}.html`)
  writeFileSync(file, page)
  const p = await browser.newPage({ viewport: { width: k.w, height: k.h }, deviceScaleFactor: k.scale })
  await p.goto(`file://${file}`)
  await p.evaluate(() => document.fonts.ready)
  await p.evaluate(() => Promise.all([...document.images].map((i) => (i.complete ? 1 : new Promise((r) => { i.onload = i.onerror = r })))))
  await (await p.$('#art')).screenshot({ path: join(OUT, `${k.name}.png`) })
  if (k.pdf) await p.pdf({ path: join(OUT, `${k.name}.pdf`), width: `${k.w}px`, height: `${k.h}px`, printBackground: true, pageRanges: '1' })
  await p.close()
  console.log(`${k.name}: ${k.w}x${k.h}@${k.scale}${k.pdf ? ' + pdf' : ''}`)
}
await browser.close()
