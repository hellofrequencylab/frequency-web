import { AdminTemplate } from '@/components/templates'
import { SegmentedLinks } from '@/components/ui/segmented-control'
import { AddTodoButton, TodayBoard } from '@/components/work/today-board'
import { requireAdmin } from '@/lib/admin/guard'
import { getCachedViewerProfile } from '@/lib/auth'
import { loadNeedsYou, type NeedsYouWho } from '@/lib/work/needs-you'

// /admin/today: TODAY IN THE CONSOLE (SCAN-1400, the "four places" plan, ADR-1994). It replaces the Console
// Work rollup (LIVE-2534): the same Today a Space console shows (components/work/today-board.tsx over the
// one needs-you model, lib/work/needs-you.ts), across the Frequency Space and every Space you run, with each
// row naming its Space. Decisions first, then to-dos by when they are due, then the ones nobody has.
// Writes go through each Space's own calendar to-do actions, which check that Space's team themselves.
//
// The gate is the one the Work page had (Site Admins and up, SCAN-1381). The Console wears the Frequency
// admin kit only: no Space theme reaches this page.

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Today' }

const firstOf = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v)

export default async function ConsoleTodayPage({ searchParams }: { searchParams: Promise<{ who?: string | string[] }> }) {
  const { profileId } = await requireAdmin('admin')
  const query = await searchParams
  // ?who=followups is the list the Growth dashboard's "Follow-ups due" number opens (LIVE-3442).
  const rawWho = firstOf(query.who)
  const who: NeedsYouWho = rawWho === 'everyone' || rawWho === 'followups' ? rawWho : 'mine'

  const me = await getCachedViewerProfile()
  const viewer = { id: profileId, name: me?.display_name ?? 'You', avatarUrl: me?.avatar_url ?? null }
  const model = await loadNeedsYou({ viewerId: profileId, scope: { all: true, includeRoot: true }, who, viewer })
  const count = model.spaces.length
  const across = `Across ${count === 1 ? '1 Space' : `${count} Spaces`}, starting with Frequency's own.`
  const base = '/admin/today'
  const root = model.spaces[0]

  return (
    <AdminTemplate
      eyebrow="Platform"
      title="Today"
      description={`${model.summary ? `${model.summary}.` : "You're clear for today."} ${across}`}
      actions={<AddTodoButton spaces={model.spaces} />}
      hideBackLink
    >
      <div className="flex flex-col gap-6">
        <SegmentedLinks
          label="Whose to-dos"
          activeHref={who === 'mine' ? base : `${base}?who=${who}`}
          links={[
            { href: base, label: 'Mine' },
            { href: `${base}?who=everyone`, label: 'Everyone' },
            { href: `${base}?who=followups`, label: 'Follow-ups' },
          ]}
        />
        <TodayBoard
          model={model}
          viewerId={profileId}
          viewer={viewer}
          unclaimedHref={who === 'mine' ? `${base}?who=everyone` : undefined}
          canEdit
          showSpace
          emptyAction={root ? { href: `/spaces/${root.slug}/settings/calendar`, label: 'Open the calendar' } : undefined}
        />
      </div>
    </AdminTemplate>
  )
}
