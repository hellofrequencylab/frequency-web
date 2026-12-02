#!/usr/bin/env node
// PERF-042: re-save oversized photos ALREADY in storage at the size new uploads get (PERF-012).
//
// WHY. Since 2026-11-19 every uploader re-encodes a JPEG, PNG or WebP over 600 KB at 2000 px on the
// longest edge (lib/library/image-shrink.ts), because the stored file is the file every visitor
// downloads and the owner ruled out the paid image optimizer. Photos stored before that, or put in
// storage by an import script, kept their original weight: on 2026-12-02 /events painted at 7.3 s on a
// throttled phone, 5.6 s of it downloading a 2.3 MB header. The owner approved shrinking the stored ones
// (decision card, 2026-12-02 15:25Z: "Yes, re-encode the big ones").
//
// WHAT IT DOES, per object over 600 KB in the bucket (JPEG, PNG or WebP only):
//   1. Downloads it and re-encodes it in the SAME format at the SAME path (URLs in the database keep
//      working): 2000 px longest edge, never enlarged, EXIF orientation applied; JPEG q82 mozjpeg,
//      WebP q82, PNG at max compression (alpha kept).
//   2. Keeps the result only when it is at least 10% smaller.
//   3. Before overwriting, copies the original to `_originals/<path>` in the same bucket. An object
//      that already has a backup is skipped, so a second run never overwrites the backup with a
//      shrunk copy.
// Dry run by default: it prints what it WOULD save. Pass --apply to write.
//
// RUN: the `reencode-photos` workflow (dispatch-only), which has the service-role secret. Locally:
//   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/reencode-stored-photos.mjs --bucket event-media [--apply]
//
// UNDO one file: copy `_originals/<path>` back over `<path>` (Supabase Storage dashboard, or storage.copy).
import { createClient } from '@supabase/supabase-js'
import sharp from 'sharp'

const args = process.argv.slice(2)
const apply = args.includes('--apply')
const bucketArg = args.indexOf('--bucket')
const bucket = bucketArg >= 0 ? args[bucketArg + 1] : 'event-media'
const MIN_BYTES = 600 * 1024 // the same threshold as WEB_SIZE_BYTES in lib/library/image-shrink.ts
const MAX_DIM = 2000 // WEB_MAX_DIM
const QUALITY = 82 // WEB_QUALITY 0.82
const BACKUP = '_originals'
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required')
  process.exit(1)
}
const supabase = createClient(url, key, { auth: { persistSession: false } })
const store = supabase.storage.from(bucket)

/** Every object under `prefix`, recursively, with its size and type. Folders come back with a null id. */
async function walk(prefix) {
  const out = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await store.list(prefix, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } })
    if (error) throw new Error(`list ${prefix || '/'}: ${error.message}`)
    for (const item of data) {
      const path = prefix ? `${prefix}/${item.name}` : item.name
      if (item.id === null) {
        // The backups, and the card-size copies (PERF-047, scripts/make-card-photos.mjs), are not originals.
        if (path === BACKUP || path === '_cards') continue
        out.push(...(await walk(path)))
      } else {
        out.push({ path, size: Number(item.metadata?.size ?? 0), type: String(item.metadata?.mimetype ?? '') })
      }
    }
    if (data.length < 1000) break
  }
  return out
}

async function exists(path) {
  const slash = path.lastIndexOf('/')
  const dir = slash >= 0 ? path.slice(0, slash) : ''
  const name = path.slice(slash + 1)
  const { data, error } = await store.list(dir, { limit: 1, search: name })
  if (error) throw new Error(`list ${dir}: ${error.message}`)
  return data.some((item) => item.name === name)
}

function encoder(type, image) {
  if (type === 'image/jpeg') return image.jpeg({ quality: QUALITY, mozjpeg: true })
  if (type === 'image/webp') return image.webp({ quality: QUALITY })
  return image.png({ compressionLevel: 9, effort: 10 })
}

const kb = (n) => `${Math.round(n / 1024)} KB`
const all = await walk('')
const big = all.filter((o) => o.size > MIN_BYTES && TYPES.has(o.type))
console.log(`${bucket}: ${all.length} objects, ${big.length} photos over ${kb(MIN_BYTES)}. ${apply ? 'APPLYING.' : 'Dry run (pass --apply to write).'}`)

let before = 0
let after = 0
let changed = 0
let failed = 0
for (const o of big) {
  try {
    if (await exists(`${BACKUP}/${o.path}`)) {
      console.log(`skip  ${o.path}: already has a backup`)
      continue
    }
    const { data, error } = await store.download(o.path)
    if (error) throw new Error(`download: ${error.message}`)
    const input = Buffer.from(await data.arrayBuffer())
    const meta = await sharp(input).metadata()
    const output = await encoder(
      o.type,
      sharp(input).rotate().resize({ width: MAX_DIM, height: MAX_DIM, fit: 'inside', withoutEnlargement: true }),
    ).toBuffer()
    if (output.length > input.length * 0.9) {
      console.log(`keep  ${o.path}: ${kb(input.length)} -> ${kb(output.length)} is not 10% smaller`)
      continue
    }
    console.log(`${apply ? 'save' : 'would'}  ${o.path}: ${meta.width}x${meta.height} ${kb(input.length)} -> ${kb(output.length)}`)
    before += input.length
    after += output.length
    changed += 1
    if (!apply) continue
    const copy = await store.copy(o.path, `${BACKUP}/${o.path}`)
    if (copy.error) throw new Error(`backup: ${copy.error.message}`)
    const put = await store.upload(o.path, output, { contentType: o.type, upsert: true, cacheControl: '3600' })
    if (put.error) throw new Error(`upload: ${put.error.message}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL  ${o.path}: ${error.message}`)
  }
}
console.log(`${apply ? 'Saved' : 'Would save'} ${changed} photos: ${kb(before)} -> ${kb(after)}. ${failed} failed.`)
if (failed) process.exit(1)
