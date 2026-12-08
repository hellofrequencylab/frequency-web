#!/usr/bin/env node
// EMAIL-108 (owner 2026-12-08): replies to founder outreach sent from the Gmail inboxes (EMAIL-107) come back
// into the Deal's conversation. A cron every 15 minutes reads each active inbox from its Gmail history
// cursor, records a reply to a thread we sent through the same path the reply bridge uses (dedupe, reopen,
// drip stop, agent notice), moves the creator Deal forward, and suppresses a permanent bounce. Fails on the
// tree before: no cron, no sync, and the reply-record step was locked inside the signed-address router.
import { readFileSync, existsSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : (bad.push(`missing ${f}`), ''))
const need = (cond, msg) => { if (!cond) bad.push(msg) }

const crons = JSON.parse(read('vercel.json') || '{}').crons ?? []
need(crons.some((c) => c.path === '/api/cron/outreach-replies' && c.schedule === '*/15 * * * *'), 'outreach-replies is not scheduled every 15 minutes')

const route = read('app/api/cron/outreach-replies/route.ts')
need(route.includes("withCronHeartbeat('outreach-replies'") && route.includes('rejectUnauthorizedCron(req)'), 'the route is not a guarded heartbeat cron')
need(route.includes("envFlag('OUTREACH_GMAIL_ENABLED')") && route.includes('gmailConfigured()'), 'the route does not stay dark behind the switch and the credentials')
need(/cronBudget\(\d+\)/.test(route) && route.includes('budget.summary('), 'the route has no work budget')

const slos = read('lib/observability/slos.ts')
need(/'outreach-replies'\]/.test(slos) && /job: 'outreach-replies'/.test(slos), 'the cron is not declared in slos.ts')

const inbound = read('lib/comms/inbound.ts')
need(/export async function recordConversationReply\(conv: ConversationRow, parsed: ParsedInboundMessage\)/.test(inbound), 'the reply-record step is not shared')
need(/return await recordConversationReply\(conv, parsed\)/.test(inbound), 'the webhook router does not use the shared reply-record step')
need(/recordConversationReply[\s\S]*stopDripEnrollments\(\{[\s\S]*reason: 'replied'/.test(inbound), 'a recorded reply no longer stops the drip')

const api = read('lib/comms/gmail-api.ts')
need(api.includes('/history?') && api.includes("historyTypes: 'messageAdded'") && api.includes("res.status === 404) return 'expired'"), 'no Gmail history read with an expired-cursor answer')
need(api.includes('https://www.googleapis.com/auth/gmail.readonly'), 'the service account cannot read the inbox')

const sync = read('lib/comms/outreach-reply-sync.ts')
need(sync.includes("'in:inbox -from:me newer_than:2d'"), 'no fallback search when the cursor is missing or expired')
need(sync.includes('findOutreachConversationId(') && sync.includes('recordConversationReply(conv, parsed)'), 'replies are not matched to the outbound thread and recorded')
need(sync.includes('isAutomatedMessage(parsed)'), 'auto-replies are not skipped')
need(/isPermanentBounce\([\s\S]{0,600}suppress\(target, 'hard_bounce'\)/.test(sync), 'permanent bounces are not suppressed')
need(sync.includes("creatorDealTouched(conv.contactId, 'contacted')"), 'a reply does not move the Deal forward')
need(/if \(rec\.id\) cursor = rec\.id/.test(sync), 'the cursor does not move only past handled records')

const mb = read('lib/comms/outreach-mailboxes.ts')
need(mb.includes("'metadata->>gmail_thread_id'") && mb.includes("'metadata->>outreach_mailbox'") && mb.includes(".eq('direction', 'outbound')"), 'the thread match is not limited to our own outbound sends from that inbox')
need(/Replies and bounces \(EMAIL-108\)/.test(read('docs/RUNBOOKS.md')), 'no RUNBOOKS note for the reply sync')

if (bad.length) {
  console.error(`EMAIL-108 FAIL (${bad.length}):\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('EMAIL-108 ok: replies and bounces to Gmail outreach come back into the conversation every 15 minutes.')
