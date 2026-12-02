// The Founding Year buttons on /pricing and in the launch emails land here (lib/pricing/founding-links.ts
// decides where each person goes; this only looks them up). Query strings such as utm tags ride along.
import { NextResponse, type NextRequest } from 'next/server'
import { getMyProfileId } from '@/lib/auth'
import { asFoundingYearPlan } from '@/lib/billing/founding-year'
import { resolveFoundingStart } from '@/lib/pricing/founding-links'
import { listOperatedSpaces } from '@/lib/spaces/operated'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest, ctx: { params: Promise<{ plan: string }> }) {
  const plan = asFoundingYearPlan((await ctx.params).plan)
  if (!plan) return NextResponse.redirect(new URL('/pricing#founding', req.url))
  const profileId = await getMyProfileId()
  const spaces = profileId ? await listOperatedSpaces(profileId) : []
  const to = new URL(resolveFoundingStart(plan, { signedIn: Boolean(profileId), spaceSlugs: spaces.map((s) => s.slug) }, req.nextUrl.searchParams.get('period') === 'month' ? 'month' : 'year'), req.url)
  for (const [k, v] of req.nextUrl.searchParams) if (k.startsWith('utm_') && !to.searchParams.has(k)) to.searchParams.set(k, v)
  return NextResponse.redirect(to)
}
