// EMAIL-145: Tell your people after a product (screen S3c). Fails when a Space team that just put a product live
// has no one-step way to email its list, post on its page and copy the link.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const rules = read('lib/spaces/tell-people-rules.ts')
const loader = read('lib/spaces/tell-people.ts')
const sheet = read('components/spaces/tell-people-sheet.tsx')
const page = read('app/(main)/spaces/[slug]/settings/shop/items/[id]/page.tsx')
const bad = []
if (!/export function tellPeopleProductDraft\(/.test(rules) || !/Something new on the shelf/.test(rules)) bad.push('no product draft')
if (!/eventStart: Date \| null/.test(rules)) bad.push('the send time still needs an event')
if (!/export async function loadTellPeopleProduct\(/.test(loader) || !/kind: 'product'/.test(loader)) bad.push('no product plan')
if (!/Your \$\{plan\.kind\} is live\. Tell your people\?/.test(sheet)) bad.push('the sheet only speaks of events')
if (!/envFlag\('SPACE_TELL_PEOPLE_ENABLED'\)/.test(page) || !/<TellPeopleSheet plan=\{tellPeople\} autoOpen=\{!!added\} \/>/.test(page)) bad.push('the item page does not offer it')
if (!read('lib/spaces/tell-people-rules.test.ts').includes('EMAIL-145')) bad.push('the EMAIL-145 test is missing')
if (bad.length) {
  console.error('EMAIL-145: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-145: a live product offers Tell your people (email at 8 AM, post, link)')
