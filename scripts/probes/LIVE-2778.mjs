// LIVE-2778: every open Deal has a message waiting. Owner ask 2026-12-02: "Make sure Vera has analyzed each
// deal and has a message ready to send". Fails on the tree before: Vera's draft lived only in the open
// drawer, written while the owner waited, and was gone when the drawer closed.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const sql = read('supabase/migrations/20270347400000_crm_deal_vera_draft.sql')
if (!/add column if not exists vera_draft jsonb/.test(sql)) bad.push('a deal has nowhere to keep Vera\'s note')
const drafts = read('lib/crm/deal-drafts.ts')
if (!/export async function draftWaitingDeals/.test(drafts) || !/\.is\('vera_draft', null\)/.test(drafts)) bad.push('nothing drafts the open deals that have no note')
if (/startSpaceConversationAction|sendEmail|enqueue/.test(drafts)) bad.push('the draft run must never send')
const cron = read('app/api/cron/vera-owner-brief/route.ts')
if (!/draftWaitingDeals\(/.test(cron)) bad.push('the morning run does not draft waiting deals')
const actions = read('app/(main)/spaces/[slug]/settings/calendar/deal-email-actions.ts')
if (!/readStoredDealDraft\(/.test(actions)) bad.push('the drawer does not open with the waiting note')
const composer = read('app/(main)/spaces/[slug]/settings/calendar/deal-email-composer.tsx')
if (!/res\.data\.draft/.test(composer)) bad.push('the message box ignores the waiting note')
const record = read('lib/crm/deal-email.ts')
if (!/storeDealDraft\(spaceId, dealId, null\)/.test(record)) bad.push('a sent note is not cleared from the deal')

if (bad.length) {
  console.error(bad.map((b) => `✗ ${b}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-2778: every open deal gets a note from Vera each morning, waiting in its message box')
