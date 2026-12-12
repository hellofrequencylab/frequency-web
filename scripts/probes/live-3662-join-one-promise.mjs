// LIVE-3662: the bare /join is the beta sign-up and nothing else (owner 2026-12-12: "busy and confusing", "This is the
// BETA sign up page, not an ad for what's happening this week", "keep it simple", "Don't mention North County",
// "Keep it generic"). One promise ("Join the Frequency beta"), one generic line, the form, one line for hosts, in one
// centered column under a quiet bar (wordmark + Log in, no menu, no footer). No events list, no counts, no perks
// list, no place names, no geo copy, no money. Supersedes LIVE-3531, LIVE-3591 (the events under the form),
// LIVE-3592 (the split offer) and LIVE-3593 (the town headline); keeps LIVE-3591's rule that the form leads.
import { existsSync, readFileSync } from 'node:fs'

const page = readFileSync('app/join/(induction)/page.tsx', 'utf8')
const join = readFileSync('components/frequency/site/pages/join/frequency-join.tsx', 'utf8')
const css = readFileSync('app/themes/frequency/site-pages-b.css', 'utf8')
const cards = readFileSync('lib/og/page-cards.ts', 'utf8')
const fails = []

if (!/<h1 id=\{headingId\}>Join the Frequency beta<\/h1>/.test(join)) fails.push('join: the headline is not "Join the Frequency beta"')
if (!/One free home for local gatherings\. Find circles and events near you, or put yours on the map\./.test(join.replace(/\s+/g, ' ')))
  fails.push('join: the one line under the headline is missing')
if (/North County|San Diego\b(?!")|FOUNDING_PLACE|Find your people/.test(join.replace(/placeholder="San Diego"/g, '')))
  fails.push('join: the page still names a place or keeps the town headline')
if (/whatsOn|activeCircles|data-join-whats-on|jb-gets|jb-proof|jb-early/.test(join)) fails.push('join: the events, counts, perks or why-now block is back')
if (/getWhatsOn|getActiveCircleCount|joinAreaFrom|x-vercel-ip/.test(page)) fails.push('page: the bare /join still reads events, counts or geo')
if (existsSync('components/frequency/site/pages/join/join-area.ts')) fails.push('join-area.ts still exists')
if (/North County/.test(page)) fails.push('page: the share description names North County')
const joinCard = cards.slice(cards.indexOf('  join: {'), cards.indexOf('},', cards.indexOf('  join: {')))
if (/North County/.test(joinCard)) fails.push('card: the /join share card names North County')
if (/\$\d|Founding Year|per month|\/mo\b/.test(join)) fails.push('join: money talk on the sign-up')

// The form leads: Google and "Join free" come before the host line.
const google = join.indexOf('<form action={signInWithGoogle}')
const joinFree = join.indexOf("'Join free'")
const host = join.indexOf('className="jb-offer-body jb-host"')
if (google < 0 || joinFree < 0 || host < 0) fails.push('join: Google, Join free or the host line is missing')
else if (host < google || host < joinFree) fails.push('join: the host line sits above the form')
if (!/Hosting something\? <Link href="\/post-your-event">Listing your events is always free\.<\/Link>/.test(join))
  fails.push('join: no free listing line for hosts')

// The quiet bar and one centered column.
if (!/<SiteShell chrome=\{false\}>\s*<div className="jb-page">\s*<JoinBar \/>/.test(page)) fails.push('page: no quiet bar (chrome-free shell + JoinBar)')
const bar = existsSync('components/frequency/site/pages/join/join-bar.tsx') ? readFileSync('components/frequency/site/pages/join/join-bar.tsx', 'utf8') : ''
if (!/href="\/sign-in"/.test(bar) || !/href="\/"/.test(bar)) fails.push('bar: not the wordmark home and Log in')
if (/grid-template-areas:"head card"/.test(css)) fails.push('css: the desktop split is back')
if (!/\.jx-panel\.jb-stage\[data-offer\]\{display:flex;flex-direction:column/.test(css)) fails.push('css: step 1 is not one centered column')

if (fails.length) {
  console.error('LIVE-3662 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3662 ok: /join is one promise, the form and one host line, generic, under a quiet bar')
