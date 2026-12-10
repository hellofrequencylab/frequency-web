#!/usr/bin/env node
// LIVE-3482 probe: the event builders offer a cover photo (the preview wears it, the finish copies it onto the event),
// Where is a venue search a signed-out visitor can use, and the preview carries the site header.
// Fails when the covers list, the shape-checked `cover` draft field, the preview's use of it, or the per-event copy at
// the finish goes missing.
import { readFileSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const covers = read('lib/feature-builder/covers.ts')
const draft = read('lib/feature-builder/draft.ts')
const preview = read('components/frequency/site/pages/feature-builder/event-page-preview.tsx')
const apply = read('lib/feature-builder/apply.ts')
const store = read('lib/events/store.ts')
const studios = ['post-your-event-studio.tsx', 'start-a-series-studio.tsx'].map((f) => read(`components/frequency/site/pages/feature-builder/${f}`))

assert.ok(/const EVENT_COVERS/.test(covers) && /export const EVENT_COVER_OPTIONS/.test(covers) && /export function eventCoverSrc/.test(covers), 'no builder covers list')
assert.equal((draft.match(/key: 'cover', max: \d+, shape: 'cover'/g) ?? []).length, 2, 'event and series drafts do not both keep a shape-checked cover')
assert.ok(/shape === 'cover'/.test(draft), 'the cover field is not checked against the covers list')
for (const s of studios) assert.ok(/key: 'cover'/.test(s) && /EVENT_COVER_OPTIONS/.test(s), 'a builder does not ask for a cover')
// LIVE-3484 retired the poster and backdrop for the member page's wide cover: the pick now rides the cover's src.
assert.ok(/eventCoverSrc\(cover \|\| DEFAULT_EVENT_COVER\)/.test(preview) && /cover=\{\{ src: coverSrc/.test(preview), 'the preview cover ignores the pick')
assert.ok(/export async function copyBuilderCover/.test(store) && /from\('event-media'\)\.upload/.test(store), 'no per-event copy of the cover')
assert.ok(/copyBuilderCover\(/.test(apply) && /fd\.set\('coverImagePath'/.test(apply), 'the finish does not hand the cover to createEvent')
const venue = read('components/frequency/site/pages/feature-builder/venue-field.tsx')
const route = read('app/api/geocode/venues/route.ts')
assert.ok(/searchVenues\(/.test(venue) && studios.every((s) => /kind: 'venue'/.test(s)), 'Where is not a venue search in both builders')
assert.ok(!/if \(!user\) return NextResponse\.json\(\[\], \{ status: 401 \}\)/.test(route) && /geocode-venues-guest-all/.test(route), 'the venue search still refuses a signed-out visitor, or a guest has no shared ceiling')
assert.ok(/fb-evp-head/.test(preview) && /SITE_MENU/.test(preview), 'the preview has no site header')
console.log('LIVE-3482 ok')
