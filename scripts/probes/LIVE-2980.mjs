// LIVE-2980: a Deal's first email reads like the founder writing to a neighbor, and a draft that does not is held
// (owner 2026-12-02 after a seven-paragraph pitch to Baba Coffee: "keep it as relaxed and human as possible").
// Fails on the tree before: the templates carried the case-study pitch and tracked links, the template was picked
// by source alone (a coffee shop got the creator note), and Vera's draft was shown with no checks at all.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []

const t = read('lib/crm/deal-email-templates.ts')
if (/case study|founding businesses|utm_|community collective/i.test(t)) bad.push('the first notes still pitch or track')
if (!/id: 'venue'/.test(t) || !/VENUE_HUNT/.test(t)) bad.push('a place that hosts gets the same note as a creator')
if (!/Daniel Tyack\\nFounder/.test(t)) bad.push('the notes are not signed the way Daniel signs')

const check = read('lib/crm/first-touch-check.ts')
if (!/FIRST_TOUCH_MAX_WORDS = 90/.test(check)) bad.push('no 90-word cap on a first note')
if (!/not in anything we know about them/.test(check)) bad.push('the personal line is not checked against what we know')

const vera = read('lib/ai/deal-email.ts')
if (!/checkDealEmail\(/.test(vera) || !/held/.test(vera)) bad.push('Vera shows drafts without the checks')

// Vera's call moved to lib/crm/deal-drafts.ts (LIVE-2778), shared by the drawer and the morning run.
const actions = read('app/(main)/spaces/[slug]/settings/calendar/deal-email-actions.ts') + read('lib/crm/deal-drafts.ts')
if (!/readLeadPage\(/.test(actions) || !/notesHaveSomethingTrue\(/.test(actions)) bad.push('Vera writes with nothing true to say')

const test = read('lib/crm/first-touch-check.test.ts')
if (!/BABA_PITCH/.test(test) || !/GOLD_VENUE/.test(test)) bad.push('the gold notes and the Baba pitch are not in the test')

const voice = read('lib/crm/outreach-voice.ts')
if (!/OUTREACH_VOICE_SPEC/.test(voice) || !/OUTREACH_GRADER_SYSTEM/.test(voice)) bad.push('there is no one voice spec for Vera and the second read')
if (!/secondRead\(/.test(vera)) bad.push('no second read scores a draft before it is shown')
const ex = read('lib/crm/outreach-voice-examples.ts')
if ((ex.match(/lead: '/g) ?? []).length < 30 || !existsSync('lib/crm/outreach-voice-examples.test.ts')) bad.push('the gold and bad example set is missing or thin')

if (bad.length) {
  console.error(bad.map((b) => `✗ ${b}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-2980: first Deal emails are short, true and founder-voiced, or held')
