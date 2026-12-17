#!/usr/bin/env node
// EMAIL-107 (owner 2026-12-08): founder cold outreach sends from Google Workspace inboxes on a separate
// domain through the Gmail API, not Resend, behind OUTREACH_GMAIL_ENABLED. Each inbox has its own warm-up
// cap (5, 10, 20, then 30 a day by week, never above daily_cap); sends rotate across inboxes and keep the
// window, consent, suppression, opt-out, postal line and one-click unsubscribe headers. Fails on the tree
// before: no outreach_mailboxes table, no Gmail transport, and every personal step went through Resend.
import { readFileSync, existsSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : (bad.push(`missing ${f}`), ''))
const need = (cond, msg) => { if (!cond) bad.push(msg) }

const sql = read('supabase/migrations/20270348800000_outreach_mailboxes.sql')
need(/create table if not exists public\.outreach_mailboxes/.test(sql), 'no outreach_mailboxes table')
for (const col of ['address text not null unique', 'active boolean not null default false', 'warmup_started_on date', 'daily_cap integer not null default 30', 'last_history_id text'])
  need(sql.includes(col), `migration lacks ${col}`)
need(/enable row level security/.test(sql) && /revoke all on public\.outreach_mailboxes from public, anon, authenticated/.test(sql), 'outreach_mailboxes is not service role only')
need(/^outreach_mailboxes\s+internal$/m.test(read('scripts/table-grants.txt')), 'no internal grant verdict')

const core = read('lib/comms/outreach-gmail-core.ts')
need(/OUTREACH_RAMP = \[5, 10, 20, 30\]/.test(core), 'the ramp is not 5, 10, 20, 30')
need(/export function outreachCapToday/.test(core) && /Math\.min\(cap, ramp\)/.test(core), 'today\'s cap is not min(daily_cap, ramp)')
need(/export function pickOutreachMailbox/.test(core), 'no inbox pick')
need(/text\/plain; charset="UTF-8"/.test(core), 'the raw message is not plain text')
need(existsSync('lib/comms/outreach-gmail-core.test.ts'), 'no unit test for the ramp')

const api = read('lib/comms/gmail-api.ts')
need(/createSign\('RSA-SHA256'\)/.test(api) && /alg: 'RS256'/.test(api), 'no RS256 service-account JWT')
need(api.includes('https://www.googleapis.com/auth/gmail.send') && api.includes('oauth2.googleapis.com/token') && api.includes('/messages/send'), 'no Gmail send')
need(/sub: mailbox/.test(api), 'the token does not act as the inbox')
need(/isSuppressed\(email\.to/.test(api), 'the Gmail transport skips the suppression list')

const compose = read('lib/comms/conversation-compose.ts')
need(/deliver\?:/.test(compose) && /input\.deliver\(/.test(compose), 'compose has no custom transport')

const runner = read('lib/spaces/drip-runner.ts')
need(runner.includes("envFlag('OUTREACH_GMAIL_ENABLED')"), 'the runner does not read OUTREACH_GMAIL_ENABLED')
need(/const gmailLane = gmailOn && founderLane/.test(runner), 'Gmail is not limited to the founder lane')
need(runner.includes('claimOutreachMailbox(now, preferred)') && runner.includes('deliver,'), 'the runner does not reserve an inbox and send through it')
// The per-Space cap runs only off the Gmail lane: before the Space loads with the switch off (main's order),
// and on a non-founder Space with the switch on; never inside the Gmail lane's branch.
need(/const spaceCapWait = [\s\S]{0,500}personalCapRemaining\(/.test(runner), 'the per-Space cap is gone')
need(/if \(!gmailOn\) \{\s*const capped = await spaceCapWait\(\)/.test(runner), 'with the switch off the per-Space cap no longer runs first')
need(/\} else if \(gmailOn\) \{[\s\S]{0,400}await spaceCapWait\(\)/.test(runner), 'a non-founder Space escapes its cap with the switch on')
const gmailBranch = /if \(gmailLane\) \{\n[\s\S]*?\n  \} else if \(gmailOn\)/.exec(runner)?.[0] ?? ''
need(gmailBranch && !gmailBranch.includes('spaceCapWait') && !gmailBranch.includes('personalCapRemaining'), 'the per-Space cap still applies on the Gmail lane')
need(runner.includes('listUnsubscribeHeaders(unsubscribeUrl)') && runner.includes('personalEmailBody('), 'the opt-out and unsubscribe headers are gone')

const mb = read('lib/comms/outreach-mailboxes.ts')
need(/\.eq\('sent_today', row\.sent_today\)/.test(mb), 'the slot reservation does not re-assert the count it read')
need(/^lib\/comms\/outreach-mailboxes\.ts$/m.test(read('scripts/admin-client-baseline.txt')), 'outreach-mailboxes is not on the admin-client baseline')

const env = read('.env.example')
for (const k of ['OUTREACH_GMAIL_ENABLED', 'GMAIL_SA_CLIENT_EMAIL', 'GMAIL_SA_PRIVATE_KEY']) need(new RegExp(`^${k}=$`, 'm').test(env), `${k} is not listed blank`)
need(/### Gmail outreach inboxes \(EMAIL-107/.test(read('docs/RUNBOOKS.md')), 'no RUNBOOKS activation gate')

{
  const personal = readFileSync('lib/spaces/drip-personal.ts', 'utf8')
  const runnerSrc = readFileSync('lib/spaces/drip-runner.ts', 'utf8')
  // Owner 2026-12-12: Saturday mornings added ("Let's add saturday mornings and track it"). Sunday stays off.
  // Owner 2026-12-16 approved one evening round ("Approve this one time"): the 18 to 21 window opens on that date only.
  if (!/GMAIL_OUTREACH_DAYS = new Set\(\[1, 2, 3, 4, 5, 6\]\)/.test(personal) || !/\{ days: GMAIL_OUTREACH_DAYS, start: 8, end: 12 \}/.test(personal)) bad.push('the Gmail inboxes have no Mon to Sat, 8 to 12 window')
  if (!/if \(gmailOn && !gmailLane && !inPersonalSendWindow\(now\)\)/.test(runnerSrc)) bad.push('a Resend lane does not keep its Tue to Thu window when the Gmail switch is on')
}
if (bad.length) {
  console.error(`EMAIL-107 FAIL (${bad.length}):\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('EMAIL-107 ok: founder outreach can send from warmed Gmail inboxes, capped per inbox, behind OUTREACH_GMAIL_ENABLED.')
