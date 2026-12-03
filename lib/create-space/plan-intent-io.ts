import 'server-only'
// The cookie half of lib/create-space/plan-intent.ts (SCAN-1362). Writable only from a route handler or a server action.

import { cookies } from 'next/headers'
import { PLAN_INTENT_COOKIE, PLAN_INTENT_MAX_AGE, decodePlanIntent, encodePlanIntent } from './plan-intent'

/** Keep the paid plan a door named, and its period when it named one (`business:month` from the builder, or `period`
 *  beside it from /launch/start). A free, missing or unknown plan leaves any earlier pick alone. */
export async function rememberPlanIntent(raw: unknown, rawPeriod?: unknown): Promise<void> {
  const got = decodePlanIntent(raw)
  if (!got) return
  const value = encodePlanIntent(got.plan, got.period ?? (typeof rawPeriod === 'string' ? rawPeriod : null))
  ;(await cookies()).set(PLAN_INTENT_COOKIE, value, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: PLAN_INTENT_MAX_AGE })
}

/** The kept plan, as createSpace's `plan`, or nothing. Fail-safe: outside a request (a script, a test) there is no
 *  cookie to read, and no plan is the safe answer, because a Space is born free either way. */
export async function planIntentCarry(): Promise<{ plan?: string; planPeriod?: string }> {
  try {
    const got = decodePlanIntent((await cookies()).get(PLAN_INTENT_COOKIE)?.value)
    if (!got) return {}
    return got.period ? { plan: got.plan, planPeriod: got.period } : { plan: got.plan }
  } catch {
    return {}
  }
}

/** Drop the kept plan once a Space carries it. */
export async function clearPlanIntent(): Promise<void> {
  ;(await cookies()).delete(PLAN_INTENT_COOKIE)
}
