import { notFound } from 'next/navigation'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { FeatureLockedNotice } from '@/components/spaces/feature-locked-notice'
import { EmptyState } from '@/components/ui/empty-state'
import { getCallerProfile } from '@/lib/auth'
import { dayKeyIn } from '@/lib/calendar/day-grid-nav'
import { listSpacePlans } from '@/lib/calendar/plans-store'
import { listTasksWithShared } from '@/lib/calendar/shared-tasks'
import { getSpaceTeam } from '@/lib/spaces/content-data'
import { setActiveSpace } from '@/lib/spaces/active-space'
import { resolveSpaceManageAccess, getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { mayChangeTodo, workSeat } from '@/lib/spaces/work-seat'
import { loadMyWork } from '@/lib/work/my-work'
import { MY_WORK_VIEW } from '@/lib/work-views/my-work'
import { TodosPlace, type TodoItem } from './todos-place'

// TO-DOS, ITS OWN SCREEN (Projects redesign build brief, step 2). Every to-do in the Space on one list,
// whichever project it sits on: it opens on your own, grouped by due week, with a line on top that adds
// one from plain words. Same shell and the same gate as Projects (settings/plans/page.tsx): a manager of
// the Space, and the `events` function.
//
// WHICH TO-DOS. crm_tasks is read through the service role (lib/crm/tasks.ts), so a to-do on a project
// shows here only when that project came back on the caller's own SESSION (listSpacePlans, where the
// database's rules decide who reads a project) or was shared in by another Space. A project the caller
// cannot read gives up none of its to-dos.

export const metadata = { title: 'To-dos' }

export default async function SpaceTodosPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // NO NEEDLESS WAITS (PERF-052): the address and the caller, then the access and the capabilities, each
  // leave together; none of them needs another's answer.
  const [{ slug }, query, caller] = await Promise.all([params, searchParams, getCallerProfile()])
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()

  const [{ canManage, staffViewing }, caps] = await Promise.all([
    resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole),
    getSpaceCapabilities(space, viewerProfileId),
  ])
  // A COLLABORATOR (build brief step 6) opens To-dos too, and sees only the projects they are on: the
  // projects come back on their own session, where the database lists them nothing else, and every
  // to-do off those projects is dropped below.
  const seat = staffViewing ? null : workSeat(caps)
  const collaborator = seat === 'collaborator'
  if (!canManage && !staffViewing && !collaborator) notFound()
  if (collaborator && !spaceFunctionAccess(space, 'events', 'admin')) notFound()
  setActiveSpace(space)

  const brandName = space.brandName ?? space.name
  const featureLocked = !staffViewing && !collaborator && !spaceFunctionAccess(space, 'events', caps.role)
  const canRead = !featureLocked && (canManage || collaborator)

  // MY WORK ACROSS SPACES (build brief step 7): read only when the address asks, and only the caller's own.
  // It leaves with the Space's own reads rather than after them.
  const [tasks, plans, team, myWork] = canRead
    ? await Promise.all([
        listTasksWithShared(space.id),
        listSpacePlans(space.id),
        getSpaceTeam(space.id),
        (async () => (query.view === MY_WORK_VIEW ? await loadMyWork(viewerProfileId) : null))(),
      ])
    : [[], [], [], null]
  const planTitle = new Map(plans.map((p) => [p.id, p.title] as const))
  const todos: TodoItem[] = tasks
    .filter((t) => (collaborator ? Boolean(t.planId) && planTitle.has(t.planId!) && t.spaceId === space.id : !t.planId || planTitle.has(t.planId) || Boolean(t.sharedFrom)))
    .map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      dueDay: t.dueAt ? t.dueAt.slice(0, 10) : null,
      assigneeId: t.assigneeProfileId,
      planId: t.planId,
      planTitle: t.planId ? (planTitle.get(t.planId) ?? t.sharedFrom ?? null) : null,
      priority: t.priority ?? null,
      labels: t.labels ?? [],
      updatedAt: t.updatedAt,
      estMinutes: t.estMinutes ?? null,
      notes: t.notes,
      own: t.spaceId === space.id,
      canChange: mayChangeTodo(seat, viewerProfileId, t.assigneeProfileId),
    }))
  // A Collaborator is shown the people on their own to-dos and nobody else on the team.
  const onTheirWork = new Set(todos.map((t) => t.assigneeId))
  const people = team.filter((m) => !collaborator || m.profileId === viewerProfileId || onTheirWork.has(m.profileId))
  // A new to-do goes on the team's own work. A Deal's follow-ups are written from the Deal.
  const projects = plans.filter((p) => p.targetKind !== 'client' && p.status !== 'done').map((p) => ({ id: p.id, title: p.title }))

  return (
    <ConsoleFocusTemplate
      back={collaborator ? { href: `/spaces/${slug}`, label: brandName } : { href: `/spaces/${slug}/settings/plans`, label: 'Projects' }}
      eyebrow={brandName}
      title="To-dos"
      description={collaborator ? 'The to-dos on the projects you are on.' : 'Everything that needs doing, who has it and when it is due.'}
      width={featureLocked ? undefined : 'wide'}
      consoleMeasure={featureLocked ? 'focus' : 'full'}
    >
      {featureLocked ? (
        <FeatureLockedNotice
          brandName={brandName}
          slug={space.slug}
          type={space.type}
          label="To-dos"
          reason={spaceFunctionAccess(space, 'events', 'admin') ? 'role' : 'disabled'}
          canManageMembers={caps.canManageMembers}
        />
      ) : !canRead ? (
        <EmptyState variant="permission" title="To-dos are for this Space's team" description="The to-dos stay with the people who run this Space." />
      ) : (
        <TodosPlace
          slug={space.slug}
          todos={todos}
          team={people.map((m) => ({ id: m.profileId, name: m.name, handle: m.handle, avatarUrl: m.avatarUrl }))}
          collaborator={collaborator}
          myWork={myWork}
          spaceId={space.id}
          viewerId={viewerProfileId}
          today={dayKeyIn(space.timeZone, new Date())}
          projects={projects}
        />
      )}
    </ConsoleFocusTemplate>
  )
}
