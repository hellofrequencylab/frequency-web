import { notFound } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { getRootSpaceSlug } from '@/lib/spaces/root-slug'
import SpaceCalendarConsolePage from '../../spaces/[slug]/settings/calendar/page'

// /admin/calendar: THE PLATFORM'S CALENDAR IN THE CONSOLE (owner 2026-11-30: "The main Frequency console
// should have a full calendar + project management"; the four places plan, ADR-1994). Frequency's own team
// calendar is its root Space's, so this draws that Space's calendar page, the very one a Space console
// draws (team suite, Team / Public views, the doors under it), inside the Admin console. Its own gates
// still run: a viewer who is not on the root Space's team gets the read-only staff preview.

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Calendar' }

export default async function AdminCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string | string[]; view?: string | string[]; y?: string | string[]; m?: string | string[]; desk?: string | string[] }>
}) {
  await requireAdmin('admin')
  const slug = await getRootSpaceSlug()
  if (!slug) notFound()
  return <SpaceCalendarConsolePage params={Promise.resolve({ slug })} searchParams={searchParams} />
}
