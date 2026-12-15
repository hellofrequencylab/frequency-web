#!/usr/bin/env node
// LIVE-3926: a host can make a Zoom meeting for an online event from its settings rail, on their own connected Zoom
// (owner 2026-12-15, "Zoom api should be connected", for the Business of Community taster and Run sessions). Zoom was
// wired only for bookings (BOOK-024), so every online event needed a link pasted by hand and the Run had none.
import { readFileSync, existsSync } from 'node:fs'

const read = (p) => (existsSync(new URL(`../../${p}`, import.meta.url)) ? readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8') : '')
const core = read('lib/events/event-zoom.ts')
const input = read('lib/events/event-zoom-input.ts')
const action = read('app/(main)/events/zoom-actions.ts')
const rail = read('components/admin/modules/event-settings-module.tsx')
const bad = []

if (!core.includes('createZoomMeeting(') || !core.includes('zoomAccessTokenFor(')) bad.push('no event path makes a meeting on the host\'s connected Zoom')
if (!core.includes(".is('online_url', null)")) bad.push('the meeting link may overwrite a link the host already set')
if (!input.includes('eventInstant(')) bad.push('the Zoom start ignores the event\'s own time zone (times are stored as wall-clock)')
if (!action.includes("caps.has('event.editSettings')")) bad.push('the action is not gated like other settings edits')
if (!rail.includes('<EventZoomButton')) bad.push('the settings rail offers no Make a Zoom meeting button')

if (bad.length) {
  console.error('LIVE-3926 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3926 ok')
