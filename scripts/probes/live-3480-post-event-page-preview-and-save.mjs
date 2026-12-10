#!/usr/bin/env node
// LIVE-3480: /post-your-event (owner 2026-12-10: "I want the event to look like an event on frequency ... Make sure they
// know they can save their event draft / post later. Don't let them bounce without getting their email").
// 1) The preview is the real public event page: the share page and the builder render the same hero component, with
//    the real guest RSVP box. 2) A save step asks for the email second, and a leave prompt asks once before they go.
// 3) The save opens a feature_funnel signup lead (attribution rides capture_signup_lead) and keeps the draft half typed.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const read = (f) => (existsSync(new URL(f, root)) ? readFileSync(new URL(f, root), 'utf8') : '')
const fb = 'components/frequency/site/pages/feature-builder/'
const bad = []
const need = (ok, msg) => { if (!ok) bad.push(msg) }

// LIVE-3486 (owner 2026-12-10 decision card, "Use the signed-in event page look"): the share page and the preview both
// draw the member event page's cover (FqEventCover) and fact lines (FqEventFact).
const body = read('components/frequency/members/event/public-event-body.tsx')
need(/<FqEventCover/.test(body) && /<FqEventFact/.test(body), 'the share page does not draw the event page cover and facts')
const preview = read(`${fb}event-page-preview.tsx`)
// LIVE-3485 (owner 2026-12-10, "This is what the event should look like"): the preview draws the member event page with its cover and facts.
need(/<FqEventCover/.test(preview) && /<FqEventFact/.test(preview) && /<GuestRsvpForm/.test(preview), 'the builder preview is not the event page with the real RSVP box')
need(!existsSync(new URL(`${fb}event-card-preview.tsx`, root)), 'the old mock event card preview is still there')
const studio = read(`${fb}post-your-event-studio.tsx`)
need(/id: 'save'[\s\S]*?save: true/.test(studio), 'Post Your Event has no save step')
need(/saveLine: 'Save a draft, post later'/.test(studio), 'Post Your Event does not say a draft can be saved')
const fs = read(`${fb}feature-studio.tsx`)
need(/saveFeatureDraftForLater/.test(fs) && /addEventListener\('mouseout'/.test(fs) && /visibilitychange/.test(fs), 'the builder has no save action or leave prompt')
const actions = read('lib/feature-builder/actions.ts')
need(/export async function saveFeatureDraftForLater/.test(actions) && /source: 'feature_funnel'/.test(actions), 'the save does not open a feature_funnel signup lead')
need(/partial: true/.test(read('app/finish/[feature]/route.ts')), 'a reminder for a half-typed draft does not reopen it')
need(!/openSpaceLine/.test(read(`${fb}post-your-event.tsx`)) && /Posting an event is always free/.test(read(`${fb}post-your-event.tsx`)), 'the cost answer still reads the beta Space line')

if (bad.length) {
  console.error('LIVE-3480: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-3480: the Post Your Event preview is the real event page, and the draft can be saved by email and posted later')
