#!/usr/bin/env node
// LIVE-4397: New World's /themes gallery Spotlight shots show the kit's photo and faces, not a broken-image icon over Arial. The shot
// script (scripts/render/theme-showcase-shots.mjs) served the Spotlight over http while the page named its picture and fonts as file://
// paths, which Chromium blocks. Fails while the script lacks the served-path rewrite and the broken-picture guard, or while any of the
// five shipped broken shots (pinned by hash) is still in the folder.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const fail = []
const script = readFileSync('scripts/render/theme-showcase-shots.mjs', 'utf8')
if (!/\.served\.html/.test(script) || !/'app\/fonts'/.test(script)) fail.push('the shot script does not rewrite file:// pictures and fonts for the served Spotlight')
if (!/naturalWidth === 0/.test(script)) fail.push('the shot script has no broken-picture guard')
const BROKEN = { tide: 'b9782a96af89442d', signal: '358030b3171e269c', bloom: '5efe07654a98b3ac', ember: '227563d77ab88856', fern: '583d55de3795ccf8' }
for (const [a, bad] of Object.entries(BROKEN)) {
  const h = createHash('sha256').update(readFileSync(`public/themes-index/s/themes/new-world/shots/${a}-spot.webp`)).digest('hex').slice(0, 16)
  if (h === bad) fail.push(`new-world ${a}-spot.webp is still the broken shot`)
}
if (fail.length) {
  console.error(`LIVE-4397 FAIL:\n  ${fail.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-4397 ok: New World gallery Spotlight shots are re-rendered with their photo and faces, and the script refuses a broken picture')
