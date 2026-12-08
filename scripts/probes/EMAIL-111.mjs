#!/usr/bin/env node
// EMAIL-111: personal-list (imported_contacts) campaigns send through the Gmail outreach lane, and the Resend send refuses them once the lane is live.
import { readFileSync, existsSync } from 'node:fs'
const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : (bad.push(`missing ${f}`), ''))
const need = (cond, msg) => { if (!cond) bad.push(msg) }
const lane = read('lib/email-studio/gmail-campaign-lane.ts')
need(/export async function sendCampaignViaGmailLane\(/.test(lane), 'no Gmail send path for a campaign')
need(lane.includes('claimOutreachMailbox(') && lane.includes('gmailDeliver('), 'the campaign lane does not use the inbox ramp and the Gmail sender')
need(lane.includes("'imported_contacts'"), 'the lane does not name the personal list segment')
if (bad.length) { console.error(`EMAIL-111: ${bad.length} problem(s)\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('EMAIL-111: ok')
