// EMAIL-157: the Emails row menu (screens D2g / P2g). Fails when the list has no per-row menu, or when Delete
// could remove anything but a draft or a failed send.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
if (!/<EmailRowMenu spaceId=\{spaceId\} slug=\{slug\} row=\{r\} \/>/.test(read('components/spaces/email/emails-list.tsx'))) bad.push('the list has no row menu')
const core = read('lib/spaces/email-list-core.ts')
for (const l of ['See results', 'Duplicate', 'Move to drafts', 'Delete']) if (!core.includes(`'${l}'`)) bad.push(`menu lacks ${l}`)
const camp = read('lib/spaces/campaigns.ts')
const del = camp.slice(camp.indexOf('export async function deleteSpaceDraftCampaign'))
if (!camp.includes('export async function duplicateSpaceCampaign')) bad.push('no duplicate action')
if (!/requireSpaceEditor\(spaceId\)/.test(del.slice(0, 400)) || !/\.in\('status', \['draft', 'failed'\]\)/.test(del.slice(0, 900))) bad.push('delete is not limited to drafts behind the editor gate')
if (!read('lib/spaces/email-row-actions.test.ts').includes('EMAIL-157')) bad.push('the EMAIL-157 test is missing')
if (bad.length) {
  console.error('EMAIL-157: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-157: every campaign row has a menu; delete only takes drafts')
