#!/usr/bin/env node
// PERF-047: the events list draws each uploaded cover from its card-size copy (`_cards/<path>`, made by
// scripts/make-card-photos.mjs on the hourly card-photos workflow), falls back to the original when the
// copy is missing, and never routes a stored upload through /_next/image (PERF-012).
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const read = (p) => (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
const data = read('app/(main)/events/index-data.ts')
const helper = read('lib/events/card-photo.ts')
const fallback = read('components/frequency/members/events/card-photo-fallback.tsx')
const body = read('components/frequency/members/events/events-body.tsx')
const script = read('scripts/make-card-photos.mjs')
const flow = read('.github/workflows/card-photos.yml')
const reencode = read('scripts/reencode-stored-photos.mjs')
const bad = []
if (!/getPublicUrl\(cardPhotoPath\(e\.cover_image_path\)\)/.test(data)) bad.push('the events list still asks for the full upload')
if (!/CARD_PHOTO_PREFIX = '_cards'/.test(helper)) bad.push('no _cards/ path for card copies')
if (!/addEventListener\('error', onError, true\)/.test(fallback) || !/naturalWidth === 0/.test(fallback)) bad.push('a missing card copy would show a broken image')
if (!/<CardPhotoFallback \/>/.test(body)) bad.push('the events body does not mount the fallback')
if (!/resize\(\{ width: CARD_WIDTH, withoutEnlargement: true \}\)/.test(script) || !/CARD_PREFIX = '_cards'/.test(script)) bad.push('the card maker does not write 800 px copies to _cards/')
if (!/cron: /.test(flow) || !/make-card-photos\.mjs/.test(flow)) bad.push('no scheduled run makes cards for new uploads')
if (!/path === '_cards'/.test(reencode)) bad.push('the re-encoder would treat card copies as originals')
if (/_next\/image/.test(data + helper + fallback)) bad.push('a stored upload goes through /_next/image (PERF-012)')
if (bad.length) {
  console.error(`PERF-047 FAIL: ${bad.join('; ')}`)
  process.exit(1)
}
console.log('PERF-047 ok: event cards load small stored copies, with the original as a fallback')
