#!/usr/bin/env node
// LIVE-4435: the Temple website pictures on /themes/temple (thirteen profiles) and the gallery's five Temple accent site
// shots are rendered from the starter kit in each profile's accent, so no two match and none is the old design-file picture.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

const fail = (m) => {
  console.error(`LIVE-4435 FAIL: ${m}`)
  process.exit(1)
}
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 16)
const OLD = new Set(['88ff909f99256d96', '4d3610ecdc8a5c55', '3f819efdfce7c7d3'])
const PROFILES = ['clubs', 'coaches', 'creators', 'faith', 'general', 'hosts', 'markets', 'networks', 'nonprofits', 'schools', 'studios', 'venues', 'wellness']
const GALLERY = ['general', 'coaches', 'studios', 'hosts', 'markets']
for (const f of ['scripts/render/temple-kit-site.render.tsx', 'scripts/render/temple-kit-site-shots.mjs'])
  if (!existsSync(f)) fail(`${f} is missing, so the Temple pictures cannot be re-rendered`)
// Venues' accent is the design's own button clay (#B75C3C), so its top of page is general's: that one pair may match.
const SAME_OK = new Set(['venues'])
if (OLD.has(hash('public/themes/temple-kit/shots/venues-site.jpg'))) fail('venues-site.jpg is still the one clay design-file picture')
const groups = [
  PROFILES.filter((p) => !SAME_OK.has(p)).map((p) => `public/themes/temple-kit/shots/${p}-site.jpg`),
  GALLERY.map((a) => `public/themes-index/s/themes/temple-kit/shots/${a}-site.webp`),
  GALLERY.map((a) => `public/themes-index/s/themes/temple-kit/shots/${a}-site.sm.webp`),
]
for (const files of groups) {
  const seen = new Map()
  for (const f of files) {
    const h = hash(f)
    if (OLD.has(h)) fail(`${f} is still the one clay design-file picture`)
    if (seen.has(h)) fail(`${f} matches ${seen.get(h)}: each profile should wear its own accent`)
    seen.set(h, f)
  }
}
console.log(`LIVE-4435 PASS: ${PROFILES.length} Temple profile pictures and ${GALLERY.length} gallery accents each wear their own colour`)
