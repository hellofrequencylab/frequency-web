import { notFound, redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { getRootSpaceSlug } from '@/lib/spaces/root-slug'

// /admin/plans: THE PLATFORM'S PLANS (owner 2026-11-30: "The main Frequency console should have a full
// calendar + project management"; the four places plan, ADR-1994). Frequency's own plans are its root
// Space's, so the Admin nav's Plans row opens that Space's console Plans: the one page a Space console
// draws, with its own gates, not a second copy of it. The link carries its query (?plan=, ?y=, ?m=).

export const dynamic = 'force-dynamic'

export default async function AdminPlansPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin('admin')
  const slug = await getRootSpaceSlug()
  if (!slug) notFound()
  const query = new URLSearchParams()
  for (const [k, v] of Object.entries(await searchParams)) for (const one of [v].flat()) if (one != null) query.append(k, one)
  const qs = query.toString()
  redirect(`/spaces/${encodeURIComponent(slug)}/settings/plans${qs ? `?${qs}` : ''}`)
}
