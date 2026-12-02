#!/usr/bin/env node
// PERF-047: a CARD-SIZE copy of every photo in the public `event-media` bucket, at `_cards/<path>`.
//
// WHY. An event card on a phone is about 360 px wide, but it downloaded the full stored upload (up to
// 2000 px, often 150-400 KB), and that photo is /events' largest paint. On 2026-12-02 a 214 KB poster
// cover took 5.2 s to arrive on a throttled phone (run 46983447488). The owner ruled out the paid image
// optimizer for stored uploads (PERF-012, 2026-11-19), so the small copy is made here, once, and stored
// beside the original: same bucket, same CDN, no per-request transform.
//
// WHAT IT DOES, per JPEG, PNG or WebP object (skipping `_originals/` and `_cards/` themselves):
//   writes `_cards/<path>`: 800 px wide at most (never enlarged), EXIF orientation applied, WebP q72,
//   whatever the original's format (every browser the site supports reads WebP). An object whose card
//   already exists and is newer than the original is skipped, so the hourly run only does new uploads.
// The page asks for the card first and falls back to the original if the card is missing
// (components/frequency/members/events/card-photo-fallback.tsx), so a brand-new upload shows at full
// size until the next run, never broken.
//
// Dry run by default. Pass --apply to write. RUN: the `card-photos` workflow (hourly + dispatch).
//   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/make-card-photos.mjs [--apply]
import { createClient } from '@supabase/supabase-js'
import sharp from 'sharp'

const BUCKET = 'event-media'
const CARD_PREFIX = '_cards'
const CARD_WIDTH = 800
const CARD_QUALITY = 72
const SKIP = new Set(['_originals', CARD_PREFIX])
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

const apply = process.argv.includes('--apply')
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required')
  process.exit(1)
}
const store = createClient(url, key, { auth: { persistSession: false } }).storage.from(BUCKET)

/** Every object under `prefix`, recursively, with size, type and last change. */
async function walk(prefix, top = true) {
  const out = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await store.list(prefix, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } })
    if (error) throw new Error(`list ${prefix || '/'}: ${error.message}`)
    for (const item of data) {
      const path = prefix ? `${prefix}/${item.name}` : item.name
      if (item.id === null) {
        if (top && SKIP.has(item.name)) continue
        out.push(...(await walk(path, false)))
      } else {
        out.push({
          path,
          size: Number(item.metadata?.size ?? 0),
          type: String(item.metadata?.mimetype ?? ''),
          changed: Date.parse(item.updated_at ?? item.created_at ?? '') || 0,
        })
      }
    }
    if (data.length < 1000) break
  }
  return out
}

/** Existing cards, keyed by the ORIGINAL's path, with their last change. */
async function cards() {
  const map = new Map()
  for (const c of await walk(CARD_PREFIX, false)) map.set(c.path.slice(CARD_PREFIX.length + 1), c.changed)
  return map
}

const kb = (n) => `${Math.round(n / 1024)} KB`
const photos = (await walk('')).filter((o) => TYPES.has(o.type))
const have = await cards()
const todo = photos.filter((o) => !(have.has(o.path) && have.get(o.path) >= o.changed))
console.log(`${BUCKET}: ${photos.length} photos, ${photos.length - todo.length} already have a card, ${todo.length} to make. ${apply ? 'APPLYING.' : 'Dry run (pass --apply to write).'}`)

let before = 0
let after = 0
let failed = 0
for (const o of todo) {
  try {
    const { data, error } = await store.download(o.path)
    if (error) throw new Error(`download: ${error.message}`)
    const input = Buffer.from(await data.arrayBuffer())
    const card = await sharp(input)
      .rotate()
      .resize({ width: CARD_WIDTH, withoutEnlargement: true })
      .webp({ quality: CARD_QUALITY })
      .toBuffer()
    before += input.length
    after += card.length
    console.log(`${apply ? 'card' : 'would'}  ${o.path}: ${kb(input.length)} -> ${kb(card.length)}`)
    if (!apply) continue
    const put = await store.upload(`${CARD_PREFIX}/${o.path}`, card, {
      contentType: 'image/webp',
      upsert: true,
      cacheControl: '31536000',
    })
    if (put.error) throw new Error(`upload: ${put.error.message}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL  ${o.path}: ${error.message}`)
  }
}
console.log(`${apply ? 'Made' : 'Would make'} ${todo.length - failed} cards: ${kb(before)} of originals -> ${kb(after)} of cards. ${failed} failed.`)
if (failed) process.exit(1)
