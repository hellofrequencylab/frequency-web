// LIVE-3056 (owner 2026-12-03: "This page is hella confusing" / "Where can I see the marketing emails that have gone
// out" / "Why are these all queued?" / "Why does marketing show no stats?"). Marketing opens on what went out, every
// number reads the one delivery truth (Resend's events), and no screen shows a raw audience id or a stale Queued.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []
const truth = read('lib/email-studio/campaign-delivery.ts')
if (!/export function deliveryStateFromEvents/.test(truth) || !/'held'/.test(truth)) bad.push('there is no single delivery state read from events (with never-sent as held)')
const readSide = read('lib/email-studio/campaign-delivery-read.ts')
if (!/readAllPages/.test(readSide) || !/'campaign_id'/.test(readSide)) bad.push('the delivery read is not by campaign and paged past the 1,000-row cap')
const panel = read('lib/messaging/control-panel.ts')
if (!/readCampaignEvents/.test(panel) || /\.in\('email', unique\)/.test(panel)) bad.push('the Control panel still reads stale row status or a capped by-email event read')
const log = read('lib/messaging/sent-log.ts')
if (!/export async function getSentLog/.test(log) || !/space_drip_enrollments/.test(log) || !/readCampaignTallies/.test(log)) bad.push('there is no Sent list covering campaigns and personal outreach from the delivery truth')
if (!/audienceLabel/.test(log)) bad.push('the Sent list shows raw audience keys')
const ws = read('components/admin/crm/marketing-workspace.tsx')
if (!/'sent'/.test(ws) || !/Waiting on you/.test(ws) || !/'drafts'/.test(ws) || !/SegmentedControl/.test(ws)) bad.push('Marketing is not arranged as Sent, Waiting on you and Drafts on the kit switcher')
const page = read('app/(main)/admin/crm/marketing/page.tsx')
if (/MarketingQuickStats/.test(page) || !/getSentLog/.test(page)) bad.push('the Marketing page still leads with the stats strip, or has no Sent list')
const label = read('lib/messaging/audience-label.ts')
if (!/1 person/.test(label)) bad.push('a one-person audience can still read as its id')
if (bad.length) {
  console.error(`LIVE-3056 open:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-3056 ok: Marketing opens on Sent, and every number reads the one delivery truth.')
