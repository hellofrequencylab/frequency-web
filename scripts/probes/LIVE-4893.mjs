// LIVE-4893: a feed post that links an event shows that event as a card under the post, and the
// composer's Share style offers the events a member said Going to. Fails while posts render the link
// as bare text or the Share list carries Practices and Journeys only.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []

const posts = read('components/frequency/members/feed/posts.tsx')
if (!/firstEventSlug\(post\.body\)/.test(posts) || !/<PostEvent slug=\{eventSlug\}/.test(posts)) bad.push('PostItem draws no event card')

const card = read('components/frequency/members/feed/post-event.tsx')
// The event's own read rule decides who sees the card: the session client for a member.
if (!/supabase\.from\('events'\)/.test(card) || /createAdminClient/.test(card)) bad.push('the card does not read the event on the session client')
if (!/publicVisibleLocation\(/.test(card)) bad.push('the card does not use the not-attending venue line')
if (!/<GoButton /.test(card)) bad.push('the card has no Go button')

const link = read('lib/feed/post-event-link.ts')
if (!/export function firstEventSlug/.test(link) || !/'new'/.test(link)) bad.push('no event link parser that skips /events/new')

const share = read('lib/feed/shareables.ts')
if (!/from\('event_rsvps'\)/.test(share) || !/kind: 'event'/.test(share)) bad.push('Share does not offer events')
if (!/kind === 'event'/.test(read('lib/feed/share-line.ts'))) bad.push('no Share line for an event')

if (!/fa-evt\{/.test(read('app/themes/frequency/members-a.css'))) bad.push('no .fa-evt style')

if (bad.length) {
  console.error('LIVE-4893: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4893: posts that link an event show its card, and Share offers events the member is going to')
