// LIVE-4975: Sent in the Email app shows every email the Space sent, not only campaigns. Fails when the list stops
// reading one-to-one emails and sequence sends, when a campaign's own one-person thread would show twice, or when a
// sequence email that went out is left out of Sent.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const auto = read('lib/spaces/automation.ts')
const hist = auto.slice(auto.indexOf('export async function listSpaceSentHistory('))
const core = read('lib/spaces/email-list-core.ts')
const list = read('lib/spaces/email-list.ts')
if (!hist.length > 0) bad.push('no loader for one-to-one and sequence sends')
if (!/\.eq\('space_id', spaceId\)/.test(hist)) bad.push('the sent history is not pinned to the Space')
if (!/dripThreads\.has/.test(hist)) bad.push("a sequence's own threads are not kept out of one-to-one emails")
if (!/listSpaceSentHistory\(spaceId, sequences\)/.test(list) || !/history\.direct,\s*history\.steps/.test(list)) bad.push('the Emails list does not read the sent history')
if (!/isCampaignRelay\(d, sentCampaigns\)/.test(core)) bad.push("a one-person campaign's thread would show twice")
if (!/tab === 'sent' && !!r\.sends\?\.sent/.test(core)) bad.push('sequence emails that went out are not in Sent')
if (!read('lib/spaces/email-list-core.test.ts').includes('LIVE-4975')) bad.push('the LIVE-4975 test is missing')
if (bad.length) {
  console.error('LIVE-4975: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4975: Sent lists campaigns, one-to-one emails and sequence emails that went out')
