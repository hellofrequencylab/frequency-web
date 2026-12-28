// EMAIL-221: one email's Results does what canvas D8c / D8d / P8d / P8e draw: a Replied tab, a link you pick shows
// its people with "Email these N people", Message beside each person, and Resend makes a draft for the people who
// did not click under a fresh subject. The follow-up audience comes from the first email's own ledger and a bad one
// narrows to nobody. Fails when any of those goes, or when a follow-up can be made for Frequency's own emails.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const ui = read('components/frequency/email/results.tsx')
const aud = read('lib/spaces/audiences.ts')
const act = read('lib/spaces/email-editor-actions.ts')
const bad = []
if (!/replied: 'Replied'/.test(ui) || !/campaignRepliers\(spaceId, id\)/.test(read('lib/spaces/email-result.ts'))) bad.push('no Replied tab')
if (!/Showing \$\{fmt\(linkCount\)\}/.test(ui) || !/Email these \{fmt\(linkCount\)\}/.test(ui)) bad.push('a link does not show its people')
if (!/startSpaceConversationAction\(slug, \{ email: person\.email, subject, body \}\)/.test(ui)) bad.push('no Message for one person')
if (!/Send it again to people who did not click/.test(ui) || !/who: 'quiet', link: null, subject, copy: true/.test(ui)) bad.push('no Resend to people who did not click')
if (!/followUp\?: FollowUp \| null/.test(aud) || !/if \(!emails\) \{/.test(aud) || !/followUpAudienceEmails\(spaceId, followUp\)/.test(aud)) bad.push('the follow-up audience is not read from the ledger, or can widen')
if (!/if \(d\.followUp != null\)/.test(aud)) bad.push('a stored follow-up is dropped (would send to everyone)')
if (!/export async function followUpSpaceEmail[\s\S]{0,300}if \(await isPlatformSpace\(spaceId\)\) return fail/.test(act)) bad.push('a follow-up can be made for a Frequency email')
if (bad.length) {
  console.error('EMAIL-221: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-221: Results shows who replied and who clicked each link, messages one person, and resends to non-clickers')
