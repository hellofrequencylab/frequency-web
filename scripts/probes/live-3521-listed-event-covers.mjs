// LIVE-3521 probe (owner 2026-12-11: "be sure the images are there"): every event we listed from Eventbrite or
// LocallyWell arrived with a source link and no picture. A pass inside the embed-events cron now copies the
// listing's own picture into event-media and sets it as the cover on every unclaimed date with that source link,
// once per event. Fails on main: nothing ever filled a listed event's cover.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const mod = read('lib/events/source-cover.ts')
const cron = read('app/api/cron/embed-events/route.ts')

assert.ok(/export async function captureListedEventCovers/.test(mod), 'no listed-event cover pass')
assert.ok(/\.is\('cover_image_path', null\)/.test(mod) && /\.is\('claimed_at', null\)/.test(mod), 'the pass could overwrite a cover or touch a claimed event')
assert.ok(/EVENT_MEDIA_BUCKET/.test(mod) && /cover_image_path: path, gallery_image_paths: \[path\]/.test(mod), 'the picture does not become the cover')
assert.ok(/source_cover: mark/.test(mod) && /\.is\('details->source_cover', null\)/.test(mod), 'a failed source would be refetched every run')
assert.ok(/_next\/image/.test(mod), 'Eventbrite og:image wrappers are not unwrapped')
assert.ok(/captureListedEventCovers\(\d+\)/.test(cron), 'the cron never runs the pass')
console.log('LIVE-3521 ok')
