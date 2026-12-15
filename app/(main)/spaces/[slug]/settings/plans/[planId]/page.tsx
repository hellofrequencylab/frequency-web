import { notFound } from 'next/navigation'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { getCallerProfile } from '@/lib/auth'
import { dayKeyIn } from '@/lib/calendar/day-grid-nav'
import { getSpacePlan } from '@/lib/calendar/plans-store'
import { planKindLabel } from '@/lib/calendar/plans-place'
import { getSpaceTeam } from '@/lib/spaces/content-data'
import { setActiveSpace } from '@/lib/spaces/active-space'
import { resolveSpaceManageAccess, getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { listPlanComments, listPlanTodos } from '../../calendar/plan-actions'
import { ProjectPage } from './project-page'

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
  const { slug, planId } = await params
  // A TO-DO OPENS OVER ITS PROJECT (build brief 2026-12-15): To-dos sends ?todo=<id>&from=todos, the page
  // opens that to-do in place and Back returns to To-dos.
  const query = await searchParams
  const openTodo = typeof query.todo === 'string' && UUID_RE.test(query.todo) ? query.todo : null
  const fromTodos = query.from === 'todos'
  if (!UUID_RE.test(planId)) notFound()
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()
  const { canManage, staffViewing } = await resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)
  if (!canManage) notFound()
  setActiveSpace(space)
  const caps = await getSpaceCapabilities(space, viewerProfileId)
  if (!staffViewing && !spaceFunctionAccess(space, 'events', caps.role)) notFound()

  const plan = await getSpacePlan(space.id, planId)
  if (!plan || plan.archivedAt) notFound()

  const [todos, comments, team] = await Promise.all([listPlanTodos(space.slug, plan.id), listPlanComments(space.slug, plan.id), getSpaceTeam(space.id)])

  return (
    <ConsoleFocusTemplate
      back={fromTodos ? { href: `/spaces/${space.slug}/settings/todos`, label: 'To-dos' } : { href: `/spaces/${space.slug}/settings/plans`, label: 'Projects' }}
      eyebrow={planKindLabel(plan.targetKind)}
      title={plan.title}
      width="wide"
      consoleMeasure="full"
    >
      <ProjectPage
        slug={space.slug}
        plan={plan}
        todos={todos}
        comments={'data' in comments ? comments.data : []}
        team={team.map((m) => ({ id: m.profileId, name: m.name, handle: m.handle }))}
        today={dayKeyIn(space.timeZone, new Date())}
        openTodoId={openTodo && todos.some((t) => t.id === openTodo) ? openTodo : null}
      />
    </ConsoleFocusTemplate>
  )
}
