// LIVE-3522 probe (owner 2026-12-11: "Fucking fix all of them", every event needs a picture): an event whose only
// artwork is a scanned poster (private network-contacts bucket) showed no picture on the public event page, which
// draws the event-media cover only. The cover pass now copies the poster into event-media as the cover, once.
// Fails on main: nothing copies a poster into a cover.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const mod = readFileSync(new URL('../../lib/events/source-cover.ts', import.meta.url), 'utf8')
assert.ok(/async function copyPosterCovers/.test(mod), 'no poster-to-cover step')
assert.ok(/storage\.from\(POSTER_BUCKET\)\.download\(row\.poster_path\)/.test(mod), 'the poster is never read')
assert.ok(/from: 'poster'/.test(mod) && /\.not\('poster_path', 'is', null\)/.test(mod), 'poster-only events are not picked or marked')
assert.ok(/covered \+= await copyPosterCovers\(limit\)/.test(mod), 'the cron pass never runs the poster step')
console.log('LIVE-3522 ok')
