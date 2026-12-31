'use server'

import { createHash } from 'node:crypto'
import { headers } from 'next/headers'
import { botCheckMissing, botCheckToken } from '@/lib/auth/bot-check'
import { rateLimitOk, claimOnce } from '@/lib/rate-limit'
import { captureLeadMagnet } from '@/lib/crm/lead-capture'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { isSuppressed } from '@/lib/suppression'
import { enqueueEmail } from '@/lib/email'
import { track } from '@/lib/analytics/track'
import { log } from '@/lib/log'
import { PRODUCTS } from '@/lib/apps/products'
import { cleanAnswers, isStarterApp, progress } from '@/lib/starter-plans/plans'
import { buildStarterPlanEmail } from '@/lib/starter-plans/email'
import { enrollStarterFollowups } from '@/lib/starter-plans/followups-io'
import { offers } from '@/components/frequency/site/pages/tools/offers'

export type EmailPlanResult = { ok: true; email: string } | { ok: false; error: string }

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/**
 * "Email me my plan" on an app page (owner 2026-12-30). The visitor asked for this copy, so it is a requested email and
 * sends during the holiday hold. Asking for it is the opt-in the consent line under the button names, so the address
 * opens a lead_magnet contact (mailable) in the Frequency CRM, labelled with the app. The plan itself is not stored: it
 * lives in this browser and in the email link's #fragment.
 */
// authz-ok: anonymous by design, it is a public lead form. The invisible bot check, a honeypot and a per-IP limit sit
// above the write; captureLeadMagnet only ever inserts into the Frequency root Space; the one email goes only to the
// address typed, at most once per address and app an hour, and never to a suppressed address.
export async function emailStarterPlan(formData: FormData): Promise<EmailPlanResult> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  if (!EMAIL_RE.test(email) || email.length > 254) return { ok: false, error: 'Enter a full email address.' }
  const app = formData.get('app')
  if (!isStarterApp(app)) return { ok: false, error: 'We could not read that plan. Reload the page and try again.' }
  let raw: unknown = {}
  const text = formData.get('answers')
  try { raw = typeof text === 'string' && text.length <= 12_000 ? JSON.parse(text) : {} } catch { raw = {} }
  const answers = cleanAnswers(app, raw)
  if (progress(app, answers).done === 0) return { ok: false, error: 'Fill in at least one answer first.' }

  // A filled honeypot is a bot: the same success, nothing written, nothing sent.
  if (String(formData.get('company') ?? '').trim()) return { ok: true, email }
  if (botCheckMissing(botCheckToken(formData))) return { ok: false, error: 'One moment, we are still checking this browser. Try again in a few seconds.' }

  const hdrs = await headers()
  const ip = hdrs.get('x-forwarded-for')?.split(',')[0]?.trim() || hdrs.get('x-real-ip') || 'unknown'
  if (!(await rateLimitOk('starter_plan', ip, 6, '10 m'))) return { ok: false, error: 'Too many tries. Give it a few minutes and try again.' }

  const appName = PRODUCTS[app][0]
  try {
    const spaceId = await loadRootSpaceId()
    if (!spaceId) throw new Error('no root Space')
    const captured = await captureLeadMagnet({ spaceId, email, magnetLabel: `Starter plan: ${appName}` })
    if (await isSuppressed(email, spaceId)) return { ok: true, email }
    const key = createHash('sha256').update(JSON.stringify([email, app])).digest('hex')
    // One copy per address and app an hour, so a double tap or a script cannot fill an inbox.
    if (!(await claimOnce(`starter_plan:${key}`, 3600))) return { ok: true, email }
    const hour = Math.floor(Date.now() / 3_600_000)
    await enqueueEmail(buildStarterPlanEmail({ to: email, app, answers, pagePath: '/tools/' + offers[app][0], appName }), {
      lane: 'transactional',
      dedupeKey: `starter_plan:${key}:${hour}`,
    })
    // The three follow-ups: a root Space drip sequence the owner switches on in Automations (off until then).
    if (captured) await enrollStarterFollowups({ spaceId, contactId: captured.contactId, app, answers, pagePath: '/tools/' + offers[app][0] })
    await track('starterplan.emailed', { app, done: progress(app, answers).done }).catch(() => false)
    return { ok: true, email }
  } catch {
    // No address, answers or provider error enters the log.
    log.error('starter_plan.email_failed', { app })
    return { ok: false, error: 'We could not send that just now. Try again in a minute.' }
  }
}
