// THE QUICK BUILDER SIGNAL SINK (SCAN-1368). The four signed-out builders post their start and claim here
// (lib/feature-builder/signal.ts), and they land in the engagement ledger through track(), the one sink, with no
// actor: there is no account yet, and /api/track drops anonymous posts by design. The twin of
// app/api/create-space/signal: rate limited by IP (fail-open, a dropped signal costs a count, never a person), a 2KB
// cap, only the closed events and props, an exactly-once key, Google only with the browser's consent. Always 204.

import { NextRequest, NextResponse } from 'next/server'
import { track } from '@/lib/analytics/track'
import { featureSignalKey, parseFeatureSignalBody } from '@/lib/feature-builder/signal'
import { funnelSignalKey, parseFunnelSignalBody } from '@/lib/analytics/funnel-steps'
import { parseSplashSignalBody, splashSignalKey } from '@/lib/funnels/splash-signal'
import { rateLimitOk } from '@/lib/rate-limit'
import { requestGoogleAllowed } from '@/lib/analytics/server-google-policy'
import { isAutomatedRequest } from '@/lib/http/bot-ua'

export const dynamic = 'force-dynamic'

const MAX_BODY = 2_000
const ok = () => new NextResponse(null, { status: 204 })

export async function POST(req: NextRequest) {
  // A crawler that renders the page runs FunnelLanding like a person, so funnel.landing counted thousands of
  // machine arrivals a day (SCAN-1573). It still gets its 204; it just never counts.
  if (isAutomatedRequest(req)) return ok()
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!(await rateLimitOk('feature-builder-signal', ip, 120, '10m', { whenUnconfigured: 'allow' }))) return ok()
  const text = await req.text().catch(() => '')
  if (!text || text.length > MAX_BODY) return ok()
  let raw: unknown
  try { raw = JSON.parse(text) } catch { return ok() }
  // THE ACQUISITION FUNNEL'S TWO ANONYMOUS STEPS (EMAIL-089) share this door: a route of their own is a new
  // function and the deploy sits at its size line. Same rules: a closed body, an exactly-once key, and never a
  // pixel (track() refuses to mirror a funnel.* event whatever is passed here).
  const funnel = parseFunnelSignalBody(raw)
  if (funnel) {
    await track(funnel.event, funnel.props, null, { idempotencyKey: funnelSignalKey(funnel), mirrorGa: false })
    return ok()
  }
  // THE SPLASH FUNNEL'S TWO STEPS (SCAN-1574): a signed-out /join?seq= visitor entered or left an address. The
  // browser already sent Google its copy (trackClient), so this first-party row never mirrors.
  const splash = parseSplashSignalBody(raw)
  if (splash) {
    await track(splash.event, splash.props, null, { idempotencyKey: splashSignalKey(splash), mirrorGa: false })
    return ok()
  }
  const body = parseFeatureSignalBody(raw)
  if (!body) return ok()
  const mirrorGa = await requestGoogleAllowed()
  await track(body.event, body.props, null, { idempotencyKey: featureSignalKey(body), mirrorGa })
  return ok()
}
