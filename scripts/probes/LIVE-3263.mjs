#!/usr/bin/env node
// LIVE-3263 (owner 2026-12-09: "populate an example event for them with full images, description and info. Have
// it listed as a private claim link"). A FlowWeb build hunt makes the organizer a PRIVATE draft of their event,
// not a public listing. Only its claim link opens it (private, so out of every list and noindexed), it runs no
// RSVP or tickets, it credits and links their page, their photos show only inside that preview, nothing is
// public until they press Publish (a claim), and an unclaimed draft is deleted after 30 days. The note that
// carries the link must say it is private until they publish it.
//
// Fails on the tree before: there is no private draft, the claim builder posts the event in public, and the
// note "I set up a page for your event on Frequency. It is yours to claim" is accepted.
// Run: node --experimental-strip-types --no-warnings --import ./scripts/probe-ts.mjs scripts/probes/LIVE-3263.mjs
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
if (!existsSync('lib/events/private-draft.ts')) {
  console.error('LIVE-3263: lib/events/private-draft.ts is missing (no private claim drafts)')
  process.exit(1)
}
const pd = await import('../../lib/events/private-draft.ts')
const { parseItem, CLAIM_SLOT } = await import('../../lib/flowweb/claim.ts')

// 1. The marker: 30 days, https photos only, at most four, and it is live only while private and unexpired.
const now = new Date('2026-12-09T12:00:00Z')
const m = pd.privateDraftMarker(now, [
  'https://img.example.com/a.jpg',
  'http://img.example.com/plain.jpg',
  'javascript:alert(1)',
  'https://img.example.com/a.jpg',
  'https://img.example.com/b.jpg',
  'https://img.example.com/c.jpg',
  'https://img.example.com/d.jpg',
  'https://img.example.com/e.jpg',
])
if (m.expires_at !== '2027-01-08T12:00:00.000Z') bad.push(`a private draft expires at ${m.expires_at}, want 30 days on`)
if (m.images.length !== 4 || m.images.some((u) => !u.startsWith('https://'))) bad.push(`preview photos are not 4 https addresses: ${JSON.stringify(m.images)}`)
const details = { private_draft: m }
if (!pd.isLivePrivateDraft(details, 'private', now.getTime())) bad.push('a fresh private draft is not live')
if (pd.isLivePrivateDraft(details, 'public', now.getTime())) bad.push('a public event counts as a private draft')
if (pd.isLivePrivateDraft(details, 'private', Date.parse('2027-01-09T00:00:00Z'))) bad.push('a draft past its 30 days still opens')
const pub = pd.publishedDetails({ ...details, flowweb: { item_id: 'x' } }, now.toISOString())
if ('private_draft' in pub || pub.listing?.state !== 'consented' || !pub.flowweb) bad.push('publishing does not drop the preview marker and record the yes')
if (pd.withoutPreviewPhotos(details).private_draft.images.length !== 0) bad.push('deleting a draft keeps their photos')

// 2. The claim item: carries the draft's details, and the note must say private until they publish.
const src = 'https://example.com/organizer'
const tail = `\n\nI found your address on ${src}. Not interested? Reply "no" and I won't write again.`
const item = (body, ev = {}) => ({
  id: 'hnt_1-abc',
  body: `Hi! Loved your event.\n\n${body}${tail}`,
  lead: {
    to: 'organizer@example.com',
    source_url: src,
    build: true,
    event: { title: 'Sound bath', starts_at: '2026-12-20T18:00:00Z', url: 'https://example.com/e', ...ev },
  },
})
const honest = `I made you a private draft of it on Frequency. It's only visible to you until you publish it: ${CLAIM_SLOT}`
const good = parseItem(item(honest, { description: 'An evening of bowls.', location: 'Encinitas', images: ['https://img.example.com/a.jpg', 'http://x.example.com/b.jpg'] }))
if ('error' in good) bad.push(`an honest build item was refused: ${good.error}`)
else {
  if (good.event.description !== 'An evening of bowls.' || good.event.location !== 'Encinitas') bad.push('the item lost the description or place')
  if (JSON.stringify(good.event.images) !== JSON.stringify(['https://img.example.com/a.jpg'])) bad.push(`the item kept non-https photos: ${JSON.stringify(good.event.images)}`)
}
if (!('error' in parseItem(item(`I set up a page for your event on Frequency. It is yours to claim: ${CLAIM_SLOT}`))))
  bad.push('the old "I set up a page for your event ... yours to claim" note is still accepted')
if (!('error' in parseItem(item(`Here is your page: ${CLAIM_SLOT}`)))) bad.push('a note that never says the draft is private until they publish is accepted')

// 3. The builder makes it private from the first insert, with the marker; the page and the actions honor it.
const io = read('lib/flowweb/claim-io.ts')
if (!/visibility: 'private'/.test(io) || !/private_draft: privateDraftMarker\(/.test(io)) bad.push('the claim builder does not make a private draft')
if (/Claim it to run it here/.test(io)) bad.push('the claim builder still writes the public "claim it" description')
const drafts = read('lib/events/event-drafts.ts')
if (!/visibility: input\.visibility === 'private' \? 'private' : 'public'/.test(drafts)) bad.push('createEventDraft cannot start a draft private')
if (!/privateDraft \? \{ visibility: 'public', details: publishedDetails\(/.test(drafts)) bad.push('claiming a private draft does not publish it')
if (!/answer === 'yes' && readPrivateDraft\(ev\.details\)\) return null/.test(drafts)) bad.push('"Keep it up" can make a private draft public without a claim')
if (!/export async function deleteExpiredPrivateDrafts\(/.test(drafts) || !/\.lt\('details->private_draft->>expires_at'/.test(drafts))
  bad.push('nothing deletes an unclaimed private draft after 30 days')
if (!/deleteExpiredPrivateDrafts\(now\)/.test(read('lib/consent/retention.ts'))) bad.push('the nightly retention job does not run the 30-day delete')
const page = read('app/(main)/events/[slug]/event-member-page.tsx')
if (!/if \(vis === 'private' && !privateDraftView\) notFound\(\)/.test(page)) bad.push('the event page does not let only the claim link open a private draft')
if (!/claimViaToken && isLivePrivateDraft\(/.test(page)) bad.push('the private draft view is not tied to its own claim link')
if (!/<PrivateDraftPhotos urls=\{privateDraftPhotos\}/.test(page)) bad.push('the private preview does not show their photos')
if (!/label=\{privateDraftView \? 'Publish it'/.test(page)) bad.push('the private draft has no Publish button')
if (!/listedForOrganizer \? listedJoin : joinActions/.test(page)) bad.push('the draft runs the RSVP box')
if (!/robots: \{ index: false, follow: false \}/.test(page)) bad.push('a non-public event is indexable')

if (bad.length) {
  console.error(bad.join('\n'))
  process.exit(1)
}
console.log('LIVE-3263: build hunts make private claim drafts: link-only, no RSVP, their page credited, Publish to go public, deleted after 30 days')
