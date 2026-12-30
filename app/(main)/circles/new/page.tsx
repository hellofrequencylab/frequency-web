import { redirect } from 'next/navigation'
import { getCallerProfile } from '@/lib/auth'
import { canCreate } from '@/lib/core/load-capabilities'
import { CircleWizard } from '@/components/circles/builder/circle-wizard'
import { getActiveTemplates, templatesEnabled } from '@/lib/circles/templates-data'

export const metadata = { title: 'Start a Circle' }

// Start a Circle. A signed-in member lands on one choice: pick a Starter Circle (a ready
// plan with a photo), or bring their own idea (describe it for Vera, or open a blank one).
// Nothing persists until a path commits a draft, at which point the wizard routes into the
// full-page builder at /circles/[slug]/edit.
export const dynamic = 'force-dynamic'

/** One carried brief field: a short single line, or nothing. */
const briefLine = (v: string | string[] | undefined, max: number) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : ''

export default async function NewCirclePage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
  const caller = await getCallerProfile()
  if (!caller) redirect('/circles')
  // Any signed-in member may start a circle (LIVE-266): the wall this comment used to
  // describe is what this change took down. The redirect is now only the signed-out and
  // suspended case. What a free member may PUBLISH is still a quantity, metered as
  // `circle_host` in feature-meters.ts and enforced where the circle goes live, never here.
  if (!(await canCreate('circle.create'))) redirect('/circles')

  // The Starter ideas the first screen leads with. A read that fails or a switched-off gallery
  // leaves the list empty, and the screen then offers only the two own-idea doors.
  const starters = (await templatesEnabled())
    ? (await getActiveTemplates()).map((t) => ({
        slug: t.slug,
        name: t.name,
        card: t.card,
        imageUrl: t.imageUrl,
        primaryPillar: t.primaryPillar,
      }))
    : []

  // A first meeting plan from /tools/circles (lib/starter-plans/plans.ts circleBrief) opens on the person's own idea.
  const params = (await searchParams) ?? {}
  const brief = { topic: briefLine(params.topic, 300), who: briefLine(params.who, 200), cadence: briefLine(params.cadence, 200) }

  return <CircleWizard starters={starters} brief={brief.topic ? brief : undefined} />
}
