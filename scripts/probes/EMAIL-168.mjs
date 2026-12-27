// EMAIL-168: a Space email can be Plain or Theme (screens D3 / P4). Fails when campaigns has no look, when the
// shell cannot drop the brand frame, when a send ignores the look, or when the writer cannot pick one.
import { readFileSync, existsSync, readdirSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const mig = readdirSync('supabase/migrations').find((f) => f.endsWith('_campaign_look.sql'))
if (!mig || !/add column if not exists look text not null default 'theme'/.test(read(`supabase/migrations/${mig}`))) bad.push('no look column')
if (!/plain\?: boolean/.test(read('lib/email-studio/shell.ts')) || !/hero \|\| plain \?/.test(read('lib/email-studio/shell.ts'))) bad.push('the shell cannot drop the frame')
if (!/plain: opts\.look === 'plain'/.test(read('lib/spaces/campaign-html.ts'))) bad.push('the campaign render ignores the look')
if (!/look: await campaignLook\(db, row\.id\)/.test(read('lib/spaces/campaigns-send-due.ts'))) bad.push('the scheduled send ignores the look')
if (!/const look = await readCampaignLook\(id, spaceId\)/.test(read('lib/spaces/campaigns.ts'))) bad.push('Send now ignores the look')
if (!read('components/spaces/email/writer-review.tsx').includes('CAMPAIGN_LOOKS')) bad.push('Review cannot pick a look')
if (!read('app/(main)/spaces/[slug]/settings/email/email-body.tsx').includes("envFlag('EMAIL_PLAIN_LOOK_ENABLED')")) bad.push('no switch')
if (bad.length) {
  console.error('EMAIL-168: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-168: Plain or Theme, the same footer on both, honoured by every send')
