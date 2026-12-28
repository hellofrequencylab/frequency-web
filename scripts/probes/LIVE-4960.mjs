// LIVE-4960: in a Space, Message member opens the Email app's writer aimed at exactly that member, and a hand-picked
// audience can never widen to the Space's whole contact book.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const aud = read('lib/spaces/audiences.ts')
if (!/contacts\?: string\[\] \| null/.test(aud)) bad.push('no hand-picked audience')
if (!aud.includes('const contacts = normalizeContactIds(d.contacts)')) bad.push('a stored hand-picked draft is dropped back to everyone')
if (!aud.includes('if (Array.isArray(effective.contacts))')) bad.push('the resolver does not narrow to the picked contacts')
if (!read('lib/spaces/email-review-core.ts').includes('if (Array.isArray(filter?.contacts)) return PICKED_KEY')) bad.push('Review reads a picked audience as the whole list')
const act = read('lib/spaces/email-editor-actions.ts')
if (!act.includes('sendSpaceEmailDraftAsConversations(spaceId, id, people.map(')) bad.push('a picked message does not send the 1:1 way')
if (!act.includes("if (Array.isArray(email.filter?.contacts)) return fail('A message to people you picked sends now.")) bad.push('a picked message can be scheduled to the cron')
const door = read('modules/crm/components/space-member-composer-actions.ts')
if (!/export async function startSpaceMemberEmailInApp\(/.test(door) || !door.includes('{ contacts: [contactId] }')) bad.push('no Space Message member door into the app')
if (!read('components/people/member-viewer/crm-member-detail.tsx').includes('startSpaceMemberEmailInApp(slug, address)')) bad.push('Space Message member still opens the old composer')
if (!read('lib/spaces/picked-audience.test.ts').includes('LIVE-4960')) bad.push('the LIVE-4960 test is missing')
if (bad.length) {
  console.error(`LIVE-4960: ${bad.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-4960 ok')
