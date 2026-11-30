import { notFound } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { getRootSpaceSlug } from '@/lib/spaces/root-slug'
import SpacePlansPage from '../../spaces/[slug]/settings/plans/page'

// /admin/plans: THE PLATFORM'S PLANS IN THE CONSOLE (owner 2026-11-30: "The main Frequency console should
// have a full calendar + project management"; the four places plan, ADR-1994). Frequency's own Plans are its
// root Space's, so this draws that Space's Plans page, the one a Space console draws, inside the Admin
// console, with that page's own gates.

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Plans' }

export default async function AdminPlansPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin('admin')
  const slug = await getRootSpaceSlug()
  if (!slug) notFound()
  return <SpacePlansPage params={Promise.resolve({ slug })} searchParams={searchParams} />
}
