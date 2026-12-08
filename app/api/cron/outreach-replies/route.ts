// EMAIL-108 budget (ADR-1252): 100 inbox messages per invocation across every outreach inbox, and the clock.
// Each inbox's history cursor moves only past fully handled records, so the tail is the next run's head.
// The clock is CRON_TIME_BUDGET_MS from lib/cron/budget.ts; app/api/cron/budget.test.ts checks the
// declaration is applied, not merely written down.
/**
 * Outreach reply sync (EMAIL-108). Founder cold outreach goes out from Google Workspace inboxes through the
 * Gmail API (EMAIL-107), so replies land in those inboxes. Every 15 minutes this reads each active inbox's new
 * mail and records replies into the conversation the outbound opened (stopping that person's drips and moving
 * their Deal forward), and suppresses addresses that bounced for good. With OUTREACH_GMAIL_ENABLED off, or the
 * service account unset, it answers `{ skipped }` and touches nothing. Requires CRON_SECRET.
 */

import { NextRequest, NextResponse } from 'next/server'
import { rejectUnauthorizedCron } from '@/lib/cron-auth'
import { withCronHeartbeat } from '@/lib/observability/cron-heartbeat'
import { cronBudget } from '@/lib/cron/budget'
import { envFlag } from '@/lib/env/string'
import { gmailConfigured } from '@/lib/comms/gmail-api'
import { syncOutreachReplies } from '@/lib/comms/outreach-reply-sync'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function handler(req: NextRequest) {
  const denied = rejectUnauthorizedCron(req)
  if (denied) return denied

  if (!envFlag('OUTREACH_GMAIL_ENABLED')) return NextResponse.json({ ok: true, skipped: 'switch off' })
  if (!gmailConfigured()) return NextResponse.json({ ok: true, skipped: 'gmail service account unset' })

  const budget = cronBudget(100)
  const counts = await syncOutreachReplies(budget.items, () => budget.exhausted())
  if (!counts) {
    console.error('[outreach-replies] could not list inboxes')
    return NextResponse.json({ error: 'outreach reply sync could not list inboxes' }, { status: 500 })
  }
  const summary = budget.summary(counts.read)
  console.info('[outreach-replies] run', { ...counts, budget: summary })
  return NextResponse.json({ ok: true, ...counts, budget: summary })
}

export const GET = withCronHeartbeat('outreach-replies', handler)
