// First-party client event sink (ADR-070, ANALYTICS.md). Accepts only client-
// emittable taxonomy events (navigation + UI interaction) — server-authoritative
// events are recorded server-side and can't be spoofed here. Member-tied (no new
// cookies); anonymous posts are dropped. Consent-gated server-side (analytics scope,
// ADR-069, same gate as /api/observe): a member who turned off Product analytics is
// silently not recorded, because every row here is keyed to their profile. Server-
// authoritative events (joins, RSVPs) call track() directly and are not affected
// (SCAN-765). Returns 204; never blocks the UI.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { track } from '@/lib/analytics/track'
import { hasConsent } from '@/lib/consent/consent'
import { isClientEvent } from '@/lib/analytics/events'
import { currentViewerAllowsAnalytics } from '@/lib/analytics/audience'
import { rateLimitOk } from '@/lib/rate-limit'
import { isReturnVisit, returnKey } from '@/lib/analytics/funnel-steps'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  let body: { event?: string; props?: Record<string, unknown> }
  try {
    body = await req.json()
  } catch {
    return new NextResponse(null, { status: 400 })
  }

  const event = body?.event
  if (!event || !isClientEvent(event)) return new NextResponse(null, { status: 400 })

  // This is a request-backed client sink, not the authoritative background business ledger.
  if (!(await currentViewerAllowsAnalytics())) return new NextResponse(null, { status: 204 })

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return new NextResponse(null, { status: 204 }) // member-tied only; drop anon

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, created_at')
    .eq('auth_user_id', user.id)
    .maybeSingle()
  if (!profile) return new NextResponse(null, { status: 204 })

  // Per-member ceiling (SCAN-1239): a script on a real login must not bloat the event tables. Over it the
  // beacon is dropped with the same 204, so it never retries. 'allow' when KV is unset: analytics is best-effort.
  if (!(await rateLimitOk('track', profile.id, 120, '1 m', { whenUnconfigured: 'allow' }))) return new NextResponse(null, { status: 204 })

  // Consent gate (ADR-069): no analytics consent → silently drop (SCAN-765).
  if (!(await hasConsent(profile.id, 'analytics'))) return new NextResponse(null, { status: 204 })

  // The browser owns its Google event. This authenticated sink records its first-party copy only.
  await track(event, body.props ?? {}, profile.id, { mirrorGa: false })
  // THE RETURN (EMAIL-089): a member who views a page on a later day, inside 30 days of sign-up, came back. The
  // stable key keeps one row per person, and the window bounds the extra write to an account's first month.
  if (event === 'nav.page_view' && isReturnVisit(profile.created_at)) {
    await track('funnel.return', {}, profile.id, { idempotencyKey: returnKey(profile.id), mirrorGa: false })
  }
  return new NextResponse(null, { status: 204 })
}
