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

export default async function SpaceTodosPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()

  const { canManage, staffViewing } = await resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)
  if (!canManage && !staffViewing) notFound()
  setActiveSpace(space)

  const brandName = space.brandName ?? space.name
  const caps = await getSpaceCapabilities(space, viewerProfileId)
  const featureLocked = !staffViewing && !spaceFunctionAccess(space, 'events', caps.role)
  const canRead = !featureLocked && canManage

  const [tasks, plans, team] = canRead ? await Promise.all([listTasksWithShared(space.id), listSpacePlans(space.id), getSpaceTeam(space.id)]) : [[], [], []]
  const planTitle = new Map(plans.map((p) => [p.id, p.title] as const))
  const todos: TodoItem[] = tasks
    .filter((t) => !t.planId || planTitle.has(t.planId) || Boolean(t.sharedFrom))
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
    }))
  // A new to-do goes on the team's own work. A Deal's follow-ups are written from the Deal.
  const projects = plans.filter((p) => p.targetKind !== 'client' && p.status !== 'done').map((p) => ({ id: p.id, title: p.title }))

  return (
    <ConsoleFocusTemplate
      back={{ href: `/spaces/${slug}/settings/plans`, label: 'Projects' }}
      eyebrow={brandName}
      title="To-dos"
      description="Everything that needs doing, who has it and when it is due."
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
          team={team.map((m) => ({ id: m.profileId, name: m.name, handle: m.handle }))}
          viewerId={viewerProfileId}
          today={dayKeyIn(space.timeZone, new Date())}
          projects={projects}
        />
      )}
    </ConsoleFocusTemplate>
  )
}
