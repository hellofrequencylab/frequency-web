import 'server-only'
import { getCallerProfile } from '@/lib/auth'
import { chartResonanceMembersOn } from '@/lib/resonance/chart-flag'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { isConsoleSpaceType } from '@/lib/spaces/types'

// Asked only after reportSpace (report-access.ts) has said no. It grants nothing: it tells "this Space is
// not here for you" (not found) apart from "you can see this Space but cannot prepare its reports"
// (a denied page with a way back). The answer is the Space's name, which the caller can already see.
export async function reportDeniedSpace(slug: string) {
  if (!chartResonanceMembersOn() || typeof slug !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/i.test(slug)) return null
  const caller = await getCallerProfile()
  if (!caller) return null
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space || space.slug !== slug || !isConsoleSpaceType(space.type)) return null
  return { name: space.name }
}
