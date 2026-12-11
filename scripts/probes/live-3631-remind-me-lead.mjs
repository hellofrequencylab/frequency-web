// LIVE-3631: "Remind me" on an unclaimed listing captures a signed-out visitor's address as a signup lead
// (capture_signup_lead, source event_rsvp, payload kind listing_reminder) with first-touch attribution, and records
// lead.captured (GA4 generate_lead). Before: the address lived only on one queued email.
import { readFileSync } from 'node:fs'
const s = readFileSync('app/(main)/events/listing-reminder-actions.ts', 'utf8')
const fails = []
if (!/rpc\('capture_signup_lead'/.test(s)) fails.push('no capture_signup_lead')
if (!/p_source: 'event_rsvp'/.test(s) || !/kind: 'listing_reminder'/.test(s)) fails.push('lead not tagged event_rsvp / listing_reminder')
if (!/resolveAcquisition\(\)/.test(s)) fails.push('no first-touch attribution on the lead')
if (!/recordVerifiedLeadCapture\(data\.id, 'event_rsvp'\)/.test(s)) fails.push('no lead.captured')
if (!/if \(!user\) await captureReminderLead/.test(s)) fails.push('capture not limited to signed-out visitors')
if (fails.length) { console.error('LIVE-3631 FAIL\n- ' + fails.join('\n- ')); process.exit(1) }
console.log('LIVE-3631 ok: Remind me captures the visitor as a lead')
