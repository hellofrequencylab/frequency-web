// EMAIL-144: Tell your people. Fails when a Space's event page gives its host no one-step way to email the Space's
// list (consent-filtered, scheduled for a good morning), post on its page and copy the link.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const rules = read('lib/spaces/tell-people-rules.ts')
const loader = read('lib/spaces/tell-people.ts')
const sheet = read('components/spaces/tell-people-sheet.tsx')
const page = read('app/(main)/events/[slug]/event-member-page.tsx')
const bad = []
if (!/export function tellPeopleSendAt\(/.test(rules) || !/TELL_SEND_HOUR = 8/.test(rules)) bad.push('no good-morning send time')
if (!/audienceCount\(input\.spaceId, \{\}\)/.test(loader)) bad.push('the count is not the campaign audience')
if (!/scheduleSpaceCampaign\(/.test(sheet) || !/createWallPost\(/.test(sheet)) bad.push('the sheet does not schedule the email and post')
if (!/Nobody has said yes to email yet/.test(sheet)) bad.push('no note when nobody subscribed')
if (!/envFlag\('SPACE_TELL_PEOPLE_ENABLED'\)/.test(page) || (page.match(/<TellPeopleSheet plan=\{tellPeople\} \/>/g) || []).length < 2) bad.push('the event page does not offer it')
if (!read('.env.example').includes('SPACE_TELL_PEOPLE_ENABLED=')) bad.push('the switch is not listed')
if (!read('lib/spaces/tell-people-rules.test.ts').includes('EMAIL-144')) bad.push('the EMAIL-144 test is missing')
if (bad.length) {
  console.error('EMAIL-144: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-144: the event page offers Tell your people (email at 8 AM to the consenting list, post, link)')
