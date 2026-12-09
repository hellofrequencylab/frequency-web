// LIVE-3344: a member who launched a Space on their own never reached Frequency's own Deals, so the warmest lead there is
// (someone who just built their business page) was invisible to Daniel. Fails while the launch does not open (or reuse)
// a root-pipeline deal with a to-do to say hi, or while that path could send the member anything.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const crm = read('lib/crm/creator-deal.ts')
const io = read('lib/launch/spotlight-io.ts')
const body = crm.slice(crm.indexOf('export async function onSpaceLaunched'))
if (!crm.includes('export async function onSpaceLaunched')) bad.push('there is no onSpaceLaunched')
if (!/source: 'space_launch'/.test(body)) bad.push('a self-serve launch does not open a deal on the root pipeline')
if (!/openCreatorDeal\(spaceId, contactId\)/.test(body)) bad.push('an open deal is not reused')
if (!/SPACE_LAUNCH_TODO_PREFIX/.test(body) || !/crm_tasks/.test(body)) bad.push('the holder gets no to-do')
if (/send|resend|enqueue|notify/i.test(body.split('\n').filter((l) => !l.trim().startsWith('*') && !l.trim().startsWith('//')).join('\n'))) bad.push('onSpaceLaunched must not send the member anything')
if (!/onSpaceLaunched\(\{ profileId, spaceName: space\.brandName \|\| space\.name, spaceSlug: space\.slug \}\)/.test(io)) bad.push('the launch does not call onSpaceLaunched once the Space is made')

if (bad.length) {
  console.error('LIVE-3344 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3344 ok: a self-serve Space launch opens a Deal and a say-hi to-do on Frequency\'s own pipeline')
