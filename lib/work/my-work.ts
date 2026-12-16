import 'server-only'
import { readablePlanTitles } from '@/lib/calendar/plans-store'
import { listOpenTasksAssignedTo } from '@/lib/crm/tasks'
import { listSeatedSpaces } from '@/lib/spaces/operated'
import type { MyWorkItem } from '@/lib/work-views/my-work'

// MY WORK ACROSS SPACES, the read half (Projects redesign build brief, step 7). The signed-in person's
// own open to-dos from every Space they hold a seat in.
//
// WHAT MAY SHOW. To-dos are read through the service role, so this file is the lock:
//   - only to-dos assigned to the caller, and only in Spaces where the caller has an active seat;
//   - a to-do on a project shows only when that project reads on the caller's own SESSION
//     (readablePlanTitles), so a Private project they were taken off gives up nothing;
//   - a to-do on no project shows only where the caller is on the team, never on a Collaborator's seat.
//
// authz-delegated: `viewerId` is the signed-in caller's own profile id (the To-dos page reads it from
// the session), never a request value.

export async function loadMyWork(viewerId: string | null): Promise<MyWorkItem[]> {
  if (!viewerId) return []
  const spaces = await listSeatedSpaces(viewerId)
  if (spaces.length === 0) return []
  const bySpace = new Map(spaces.map((s) => [s.id, s] as const))
  const tasks = await listOpenTasksAssignedTo(viewerId, spaces.map((s) => s.id))
  const titles = await readablePlanTitles(tasks.flatMap((t) => (t.planId ? [t.planId] : [])))
  const out: MyWorkItem[] = []
  for (const t of tasks) {
    const space = t.spaceId ? bySpace.get(t.spaceId) : undefined
    if (!space) continue
    if (t.planId ? !titles.has(t.planId) : !space.team) continue
    out.push({
      id: t.id,
      title: t.title,
      status: t.status,
      dueDay: t.dueAt ? t.dueAt.slice(0, 10) : null,
      assigneeId: t.assigneeProfileId,
      planId: t.planId ?? null,
      planTitle: t.planId ? (titles.get(t.planId) ?? null) : null,
      priority: t.priority ?? null,
      spaceId: space.id,
      spaceSlug: space.slug,
      spaceName: space.name,
    })
  }
  return out
}
