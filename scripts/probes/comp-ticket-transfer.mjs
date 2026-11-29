#!/usr/bin/env node
// LIVE-2571 probe: a host can comp a ticket, transfer a ticket and take a comp back, and the money
// side keeps the payer. Passes when every consequence below holds in the tree.
import { readFileSync, readdirSync } from 'node:fs'

const fail = (m) => {
  console.error(`LIVE-2571: ${m}`)
  process.exit(1)
}
const read = (p) => {
  try {
    return readFileSync(p, 'utf8')
  } catch {
    fail(`cannot read ${p}`)
    return ''
  }
}

const sql = readdirSync('supabase/migrations')
  .filter((f) => f.endsWith('.sql'))
  .map((f) => read(`supabase/migrations/${f}`))
  .join('\n')
if (!/amount_cents\s*>\s*0\s+or\s+\(amount_cents\s*=\s*0\s+and\s+comped_at\s+is\s+not\s+null\)/.test(sql))
  fail('event_tickets still refuses a zero-amount comp')
for (const fn of ['comp_ticket_atomic', 'transfer_ticket_atomic', 'release_comp_ticket']) {
  if (!new RegExp(`create or replace function public\\.${fn}\\(`).test(sql)) fail(`no ${fn} function`)
}
if (!/paid_by_profile_id/.test(sql)) fail('a transfer has nowhere to keep who paid')

const actions = read('app/(main)/events/[slug]/manage/attendance-actions.ts')
for (const a of ['compTicketFromManage', 'transferTicketFromManage', 'releaseCompFromManage']) {
  if (!new RegExp(`export async function ${a}\\(`).test(actions)) fail(`no ${a} host action`)
}
const sections = read('app/(main)/events/[slug]/manage/sections.tsx')
if (!/<CompTicketForm\b/.test(sections) || !/<TransferTicketButton\b/.test(sections) || !/<ReleaseCompButton\b/.test(sections))
  fail('the guest list does not offer comp, transfer and take back')

if (!/paid_by_profile_id/.test(read('lib/billing/ticket-refund-notify.ts'))) fail('a refund notice still goes to the holder, not the payer')
if (!/comped_at/.test(read('lib/commerce/space-refunds.ts'))) fail('a comp can still reach the money refund path')
if (!/\.is\('comped_at', null\)/.test(read('lib/commerce/space-sales.ts'))) fail('comps still list as sales in Orders')

process.exit(0)
