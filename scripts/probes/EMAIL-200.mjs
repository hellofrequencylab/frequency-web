// EMAIL-200: Frequency's own emails (the root Space) in the Email app keep the platform audience and send path.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-200: ${m}`)
  process.exit(1)
}
const actions = read('lib/spaces/email-editor-actions.ts')
const now = actions.slice(actions.indexOf('export async function sendSpaceEmailNow'), actions.indexOf('export async function scheduleSpaceEmail'))
if (!now.includes('isPlatformSpace(spaceId)') || !now.includes('sendNowAction(id)')) fail('Send now on the root Space skips the platform send')
if (now.indexOf('sendNowAction(id)') > now.indexOf('sendSpaceEmailDraft(')) fail('the platform check runs after the Space seam')
const sched = actions.slice(actions.indexOf('export async function scheduleSpaceEmail'))
if (!sched.includes('scheduleCampaignAction(id, { segment, scheduledAt: iso })')) fail('Schedule on the root Space stores a list the cron never reads')
if (!actions.includes('loadPlatformReview(space.id, id)') || !actions.includes('pickPlatformList(space.id, id, key)')) fail('Review on the root Space shows a Space list')
const lib = read('lib/spaces/platform-email.ts')
if (!lib.includes('writerGate()') || !lib.includes('countAudience(segment)')) fail('the platform list is not gated or not counted the send way')
if (!read('lib/spaces/platform-email-core.ts').includes('!isQuietSegment(o.key)')) fail('Review offers the quiet lists Send now refuses')
console.log("EMAIL-200: Frequency's own emails in the app send the platform way")
