import { notFound } from 'next/navigation'
import { EmptyState } from '@/components/ui/empty-state'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { getCallerProfile } from '@/lib/auth'
import { dayKeyIn } from '@/lib/calendar/day-grid-nav'
import { listPlanMemberIds } from '@/lib/calendar/plan-members-store'
import { getSpacePlan, privatePlanOwner } from '@/lib/calendar/plans-store'
import { maySetProjectVisibility, privateProjectNotice, seesPrivateAsAdmin } from '@/lib/calendar/project-privacy'
import { planKindLabel } from '@/lib/calendar/plans-place'
import { getSpaceTeam } from '@/lib/spaces/content-data'
import { setActiveSpace } from '@/lib/spaces/active-space'
import { resolveSpaceManageAccess, getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { workSeat } from '@/lib/spaces/work-seat'
import { listTasks } from '@/lib/crm/tasks'
import { listPlanComments, listPlanTodos } from '../../calendar/plan-actions'
import { ProjectPage } from './project-page'
import { isStaff } from '@/lib/core/roles'
import { requireStaffAal2 } from '@/lib/auth/mfa'
import { loadProjectChemistry } from '@/lib/team/team'
import { ProjectTeamChemistry } from '@/components/team/project-team-chemistry'
import { loadSpaceProjectChemistry } from '@/lib/team/space-chemistry'

// A PROJECT'S OWN PAGE (owner 2026-12-15: "when somebody clicks on the project, it has its own project page
// with easily managed to-do lists"; Projects redesign build brief, step 4). The page is the work: the
// to-do lists, who has each and when, and the talk. The side panel it opens holds the project's settings
// and nothing else. Everything is read here, on the server, in one pass, so the page opens whole.
//
// WHO READS IT. The same gate as Projects (a manager of the Space, and the `events` function), and the
// project itself is read on the caller's own SESSION (getSpacePlan), where the database's rules decide:
// a Private project the caller is not on is a 404, to-dos and all.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const metadata = { title: 'Project' }

export default async function SpaceProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; planId: string }>
  searchParams: Promise<{ todo?: string | string[]; from?: string | string[] }>
}) {
  // NO NEEDLESS WAITS (PERF-052): the address, the caller, then the access and the capabilities each
  // leave together; none of them needs another's answer.
  const [{ slug, planId }, query, caller] = await Promise.all([params, searchParams, getCallerProfile()])
  // A TO-DO OPENS OVER ITS PROJECT (build brief 2026-12-15): To-dos sends ?todo=<id>&from=todos, the page
  // opens that to-do in place and Back returns to To-dos.
  const openTodo = typeof query.todo === 'string' && UUID_RE.test(query.todo) ? query.todo : null
  const fromTodos = query.from === 'todos'
  if (!UUID_RE.test(planId)) notFound()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()
  const [{ canManage, staffViewing }, caps] = await Promise.all([
    resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole),
    getSpaceCapabilities(space, viewerProfileId),
  ])
  // A COLLABORATOR opens the page of a project they are on (build brief step 6). Which projects those are
  // is the database's answer: the project is read below on their own session and any other is not found.
  const collaborator = !canManage && !staffViewing && workSeat(caps) === 'collaborator'
  if (!canManage && !collaborator) notFound()
  setActiveSpace(space)
  if (!staffViewing && !spaceFunctionAccess(space, 'events', collaborator ? 'admin' : caps.role)) notFound()

  const plan = await getSpacePlan(space.id, planId)
  // A LINK TO A PRIVATE PROJECT (build brief step 6): someone on the team who is not on it is told it is
  // private and who to ask, never shown a bare "not found". Its title and everything in it stay unread.
  const hidden = plan || collaborator ? null : await privatePlanOwner(space.id, planId)
  if (hidden) {
    const owner = hidden.ownerProfileId ? (await getSpaceTeam(space.id)).find((m) => m.profileId === hidden.ownerProfileId) : null
    return (
      <ConsoleFocusTemplate back={{ href: `/spaces/${space.slug}/settings/plans`, label: 'Projects' }} eyebrow="Project" title="Private project" width="wide" consoleMeasure="full">
        <div data-project-private-notice>
          <EmptyState title="This project is private" description={privateProjectNotice(owner?.name ?? null)} />
        </div>
      </ConsoleFocusTemplate>
    )
  }
  if (!plan || plan.archivedAt) notFound()

  const membersRead = plan.visibility === 'private' ? listPlanMemberIds(plan.id) : Promise.resolve<string[]>([])
  // The team's reader answers an Editor. A Collaborator's to-dos are read straight off the project, which
  // already came back on their own session above; the talk stays with the team. One round either way.
  const [todos, comments, team, memberIds, collaboratorTodos] = await Promise.all([listPlanTodos(space.slug, plan.id), listPlanComments(space.slug, plan.id), getSpaceTeam(space.id), membersRead, collaborator ? listTasks({ spaceId: space.id, planId: plan.id, limit: 200 }) : null])
  const shownTodos = collaboratorTodos ?? todos
  const onProject = new Set([plan.ownerProfileId, viewerProfileId, ...shownTodos.map((t) => t.assigneeProfileId)])
  const people = collaborator ? team.filter((m) => onProject.has(m.profileId)) : team
  const isAdmin = caps.isAdmin || staffViewing
  // TEAM CHEMISTRY (Birth Chart Resonance T1): platform staff, the people who read /admin/team, see how to ask
  // each teammate on this project, its mix, and the best partner to bring in. Anyone else gets nothing, and a
  // read that fails, or a staff session without its two-step code, draws nothing rather than breaking the page.
  const chemistry = isStaff(caller?.webRole) && !collaborator
    ? await requireStaffAal2({ mode: 'throw' })
        .then(() => loadProjectChemistry([plan.ownerProfileId, ...shownTodos.filter((t) => t.status !== 'done').map((t) => t.assigneeProfileId)]))
        .catch(() => null)
    : null
  // CHEMISTRY FOR SPACE ADMINS (Birth Chart Resonance S1, LIVE-4406): the same panel over the Space's own team,
  // only people who shared their chart chip and turned Birth Chart Resonance on. Behind the members' switch.
  const spaceChemistry = !chemistry && caps.isAdmin && !collaborator
    ? await loadSpaceProjectChemistry(team, [plan.ownerProfileId, ...shownTodos.filter((t) => t.status !== 'done').map((t) => t.assigneeProfileId)]).catch(() => null)
    : null

  return (
    <ConsoleFocusTemplate
      back={fromTodos || collaborator ? { href: `/spaces/${space.slug}/settings/todos`, label: 'To-dos' } : { href: `/spaces/${space.slug}/settings/plans`, label: 'Projects' }}
      eyebrow={planKindLabel(plan.targetKind)}
      title={plan.title}
      width="wide"
      consoleMeasure="full"
    >
      <ProjectPage
        slug={space.slug}
        plan={plan}
        todos={shownTodos}
        comments={'data' in comments ? comments.data : []}
        team={people.map((m) => ({ id: m.profileId, name: m.name, handle: m.handle, avatarUrl: m.avatarUrl }))}
        collaboratorId={collaborator ? viewerProfileId : null}
        today={dayKeyIn(space.timeZone, new Date())}
        openTodoId={openTodo && shownTodos.some((t) => t.id === openTodo) ? openTodo : null}
        canSetPrivacy={maySetProjectVisibility({ isAdmin: caps.isAdmin, viewerId: viewerProfileId, ownerId: plan.ownerProfileId })}
        askHints={(chemistry ?? spaceChemistry)?.asks ?? null}
        teamPanel={chemistry ? <ProjectTeamChemistry chemistry={chemistry} /> : spaceChemistry ? <ProjectTeamChemistry chemistry={spaceChemistry} scope="space" /> : null}
        seesAsAdmin={seesPrivateAsAdmin({ visibility: plan.visibility ?? 'team', isAdmin, viewerId: viewerProfileId, ownerId: plan.ownerProfileId, memberIds })}
      />
    </ConsoleFocusTemplate>
  )
}
