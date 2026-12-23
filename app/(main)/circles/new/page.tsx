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

export default async function NewCirclePage() {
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

  return <CircleWizard starters={starters} />
}
