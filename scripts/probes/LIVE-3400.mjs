#!/usr/bin/env node
// LIVE-3400 (owner 2026-12-10: "Get every line of code locked in"). Pins the consequence: the Hearts on Fire site's faces,
// logos, photographs and icons are served from the repo, every one a real file of the right kind.
import { existsSync, readFileSync } from 'node:fs'

const root = 'public/sites/hearts-on-fire'
const want = {
  fonts: ['SofiaSansExtraCondensed-600-800.woff2', 'Barlow-400.woff2', 'Barlow-500.woff2', 'Barlow-600.woff2', 'Barlow-700.woff2', 'IBMPlexMono-400.woff2', 'IBMPlexMono-500.woff2', 'IBMPlexMono-600.woff2'],
  logo: ['Hearts-on-Fire-Logo.png', 'Hearts-on-Fire-Logo-White.png', 'hof-mark-dark.png', 'hof-mark-light.png', 'hof-mark-mask.png', 'mark-82677473.png'],
  photos: ['circle-fire-day.jpg', 'circle-fire-night.jpg', 'circle-sunset.jpg', 'conversation-bw.jpg', 'daniel-tyack.jpg', 'desert-retreat.jpg', 'ridgeline-dusk.jpg', 'summit.jpg'],
  icons: ['arrow-right.svg', 'calendar-check.svg', 'check.svg', 'compass.svg', 'external-link.svg', 'flame.svg', 'graduation-cap.svg', 'life-buoy.svg', 'list-checks.svg', 'message-circle.svg', 'repeat.svg', 'users.svg'],
}
const MAGIC = { woff2: 'wOF2', png: '\x89PNG', jpg: '\xff\xd8\xff', svg: '<svg' }
const bad = []
for (const [dir, files] of Object.entries(want)) for (const f of files) {
  const p = `${root}/${dir}/${f}`
  if (!existsSync(p)) { bad.push(`${p} is missing`); continue }
  const head = readFileSync(p).subarray(0, 64).toString('latin1')
  if (!head.includes(MAGIC[f.split('.').pop()])) bad.push(`${p} is not a ${f.split('.').pop()} file`)
}
if (bad.length) {
  console.error(`LIVE-3400 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3400 ok: the Hearts on Fire faces, logos, photographs and icons are served')
