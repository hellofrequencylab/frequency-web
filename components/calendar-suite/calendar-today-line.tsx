import { SuiteNeedsYou } from './suite-needs-you'
import { loadNeedsYou } from '@/lib/work/needs-you'

// THE CALENDAR'S "WAITING ON YOU" LINE, READ FROM TODAY (owner 2026-12-01, the simplify audit: "One count
// of what is waiting"). The calendar used to count by its own rule (everyone's late to-dos, clashes and
// undated to-dos), and Today by another (yours), so the two numbers disagreed. This is Today's own
// summary line (lib/work/needs-you.ts, Mine), drawn above the calendar with one link to Today. A server
// component the page mounts under <Suspense>, so the calendar never waits on it.
//
// authz-delegated: the page mounts it only for a viewer it has already proved may manage this Space.

export async function CalendarTodayLine({ space, viewerId }: { space: { id: string; slug: string; name: string; timeZone?: string | null }; viewerId: string }) {
  const model = await loadNeedsYou({ viewerId, scope: { space }, who: 'mine' })
  // Only what waits now: when nothing is late, due, tagged or to decide, the calendar says nothing.
  const c = model.counts
  const waiting = c.overdue + c.today + c.tagged + c.decide > 0
  return <SuiteNeedsYou summary={waiting ? model.summary : ''} href={`/spaces/${space.slug}/settings/today`} />
}
