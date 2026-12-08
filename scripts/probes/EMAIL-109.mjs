#!/usr/bin/env node
// EMAIL-109 (owner 2026-12-08, "keep frequencylocal as CLEAN as possible", ~100 scraped leads a day): the
// Gmail outreach inboxes protect themselves. A permanent bounce is counted against the inbox that sent it,
// an inbox whose bounces cross the line (3+ and over 4% of its last 14 days of sends) stops sending, and a
// person's first note is skipped when their domain takes no mail at all. Fails on the tree before: bounces
// were suppressed but never counted per inbox, nothing paused an inbox, and dead domains were sent to.
import { readFileSync, existsSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : (bad.push(`missing ${f}`), ''))
const need = (cond, msg) => { if (!cond) bad.push(msg) }

const core = read('lib/comms/outreach-gmail-core.ts')
need(/export const OUTREACH_BOUNCE_PAUSE_MIN = 3\b/.test(core) && /export const OUTREACH_BOUNCE_PAUSE_RATE = 0\.04\b/.test(core), 'no bounce pause line')
need(/export function outreachMailboxUnhealthy\(/.test(core), 'no pure pause rule')

const boxes = read('lib/comms/outreach-mailboxes.ts')
need(boxes.includes("export const OUTREACH_BOUNCE_EVENT = 'outreach.bounced'"), 'bounces have no event type of their own')
need(/export async function readOutreachMailboxHealth\(/.test(boxes) && boxes.includes("'metadata->>outreach_mailbox'") && boxes.includes("'payload->>outreach_mailbox'"), 'no per-inbox send and bounce count')
need(/export async function pauseOutreachMailbox\([\s\S]{0,300}update\(\{ active: false \}\)/.test(boxes), 'nothing can pause an inbox')

const sync = read('lib/comms/outreach-reply-sync.ts')
need(/suppress\(target, 'hard_bounce'\)[\s\S]{0,600}recordEmailEvent\(\{ email: target, eventType: OUTREACH_BOUNCE_EVENT/.test(sync), 'a bounce is not counted against its inbox')
need(/outcomes\.includes\('bounced'\) && \(await pauseIfUnhealthy\(mb\)\)/.test(sync) && /outreachMailboxUnhealthy\(health\)/.test(sync), 'the sync never pauses an unhealthy inbox')

const mx = read('lib/comms/mail-domain-check.ts')
need(mx.includes("from 'node:dns/promises'") && /export async function mailDomainVerdict\(/.test(mx), 'no mail-domain check')
need(/nullMx/.test(mx) && /resolve4/.test(mx) && /'unknown'/.test(mx), 'the check ignores null MX, the implicit MX or a resolver fault')

const runner = read('lib/spaces/drip-runner.ts')
need(/gmailLane && typeof row\.context\?\.outreach_mailbox !== 'string'[\s\S]{0,400}mailDomainVerdict\(emailDomain\(email\)\)\) === 'no'\) return \{ kind: 'stop', reason: 'no_mail_domain' \}/.test(runner), 'first outreach notes are not skipped for dead domains')

if (bad.length) {
  console.error(`EMAIL-109: ${bad.length} problem(s)\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('EMAIL-109: outreach inboxes pause on bounces and skip dead domains')
