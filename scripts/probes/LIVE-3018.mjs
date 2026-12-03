// LIVE-3018: every outreach first note says hi and notices their work before it asks for anything (owner 2026-12-02 on
// the Yoga Fits Me draft: "an INTRO email that's supposed to acknowledge her existence before bossing her around").
// Fails on the tree before: the checks let "Hi", "(unclaimed)", "showed up in our local search" and a missing sign-off
// through, the founder sequences opened "Hi" and told her to claim it, and Vera read our own bookkeeping words.
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const bad = []
const check = read('lib/crm/first-touch-check.ts')
if (!/function opening\(/.test(check) || !/not "Hey"/.test(check)) bad.push('the checks do not look at how the note opens')
if (!/before it says anything about them/.test(check) || !/about us, not them/.test(check)) bad.push('an opening that asks or talks about us is not held')
if (!/system notice/.test(check) || !/signOff/.test(check)) bad.push('system wording or a missing sign-off is not held')
if (!/JENNIFER_BAD/.test(read('lib/crm/first-touch-check.test.ts'))) bad.push('the Yoga Fits Me draft is not a never-again test')
const seq = read('lib/crm/founder-outreach-copy.ts')
if (/'Hi \{\{first_name\}\}/.test(seq) || /Claiming it|RSVPs|10-minute walkthrough be useful/.test(seq)) bad.push('the founder sequences still open "Hi" or pitch in email 1')
if (!/checkDealEmail\(/.test(read('lib/crm/founder-outreach-copy.test.ts'))) bad.push('the sequences are not run through the checks')
if (!/export function notesForVera/.test(read('lib/ai/deal-email-core.ts'))) bad.push('Vera still reads our own bookkeeping words')
if (!/signOff: facts\.template/.test(read('lib/ai/deal-email.ts'))) bad.push("Vera's notes are not held to Daniel's sign-off")
if (bad.length) {
  console.error(bad.map((b) => `✗ LIVE-3018: ${b}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3018: outreach notes say hi and notice their work before asking anything')
