import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { log } from '@/lib/log'
import { dayKeyIn } from '@/lib/calendar/day-grid-nav'
import { parseStoredChart } from '@/lib/astrology/chart-data'
import { parseBirthSky } from '@/lib/astrology/sky-data'
import {
  TEAM_TAG,
  buildTeamBoard,
  teamAstro,
  type TeamAstro,
  type TeamBoard,
  type TeamGroup,
  type TeamPlanRow,
  type TeamPersonRow,
  type TeamRoleRow,
  type TeamSpaceRow,
  type TeamTaskRow,
} from './team-core'

// THE TEAM BOARD, the read and write half (owner 2026-12-13). The pure model is ./team-core.
//
// Reads with the service role: the board crosses every Space (a teammate's to-dos and projects live in
// whichever Space they work in), so no one session can see it all. Every read fails safe to an empty list with
// a log line, so a slow table shows fewer facts, never a broken page.
//
// authz-delegated: every caller is /admin/team (page and actions), which runs requireAdmin('admin') first.

const db = () => createAdminClient()
const TEAM_SPACE_ROLES = ['admin', 'editor', 'moderator']
const MAX = 500

type Row = Record<string, unknown>
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

async function rows(label: string, run: () => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Row[]> {
  try {
    const { data, error } = await run()
    if (error) {
      log.warn('team.read_failed', { part: label, db_error: error.message })
      return []
    }
    return (data ?? []) as Row[]
  } catch (err) {
    log.warn('team.read_failed', { part: label, error: err instanceof Error ? err.message : String(err) })
    return []
  }
}

function person(p: Row): TeamPersonRow {
  const handle = str(p.handle)
  return {
    id: String(p.id),
    name: str(p.display_name)?.trim() || (handle ? `@${handle}` : 'Member'),
    handle,
    avatarUrl: str(p.avatar_url),
    lastSeenAt: str(p.last_seen_at),
  }
}

async function readPeople(ids: readonly string[]): Promise<TeamPersonRow[]> {
  if (ids.length === 0) return []
  const data = await rows('people', () => db().from('profiles').select('id, display_name, handle, avatar_url, last_seen_at').in('id', [...ids]))
  return data.map(person)
}

async function readTeamTags(): Promise<{ profileId: string; context: unknown }[]> {
  const data = await rows('tags', () => db().from('member_tags').select('profile_id, context').eq('tag_key', TEAM_TAG).is('expires_at', null).limit(MAX))
  return data.map((r) => ({ profileId: String(r.profile_id), context: r.context }))
}

/** The whole board: every tagged teammate with their to-dos, projects and connections. */
export async function loadTeamBoard(now: Date = new Date()): Promise<TeamBoard> {
  const tags = await readTeamTags()
  const ids = [...new Set(tags.map((t) => t.profileId))]
  if (ids.length === 0) return buildTeamBoard({ tags: [], people: [], tasks: [], plans: [], spaces: [], roles: [], today: dayKeyIn(null, now) })

  const [people, taskRows, ownedPlans, memberRows, spaceRows, roleRows, prefRows] = await Promise.all([
    readPeople(ids),
    rows('tasks', () => db().from('crm_tasks').select('id, title, due_at, assignee_profile_id, plan_id, space_id').eq('status', 'open').in('assignee_profile_id', ids).limit(MAX)),
    rows('plans_owned', () => db().from('space_plans').select('id, title, status, due_on, target_kind, space_id, owner_profile_id').is('archived_at', null).in('owner_profile_id', ids).limit(MAX)),
    rows('plan_members', () => db().from('space_plan_members').select('plan_id, profile_id').in('profile_id', ids).limit(MAX)),
    rows('spaces', () => db().from('space_members').select('profile_id, role, spaces(name, slug)').eq('status', 'active').in('role', TEAM_SPACE_ROLES).in('profile_id', ids).limit(MAX)),
    rows('library_roles', () => db().from('build_access_grants').select('profile_id, target').eq('scope', 'role').in('profile_id', ids).limit(MAX)),
    // Astrology only for members who opted in on their own match settings (ADR-419); romance_mode is never read.
    rows('astrology', () => db().from('member_match_prefs').select('profile_id, birth_data, natal_chart, birth_sky').eq('astrology_opt_in', true).in('profile_id', ids)),
  ])

  // Projects a teammate collaborates on but does not own, then every collaborator on all of them.
  const ownedIds = new Set(ownedPlans.map((p) => String(p.id)))
  const extraIds = [...new Set(memberRows.map((m) => String(m.plan_id)).filter((id) => !ownedIds.has(id)))]
  const [extraPlans, allMembers] = await Promise.all([
    extraIds.length ? rows('plans_shared', () => db().from('space_plans').select('id, title, status, due_on, target_kind, space_id, owner_profile_id').is('archived_at', null).in('id', extraIds)) : Promise.resolve([]),
    rows('plan_members_all', () => db().from('space_plan_members').select('plan_id, profile_id').in('plan_id', [...ownedIds, ...extraIds].slice(0, MAX))),
  ])
  const planRows = [...ownedPlans, ...extraPlans]

  // Space handles for links (projects and to-dos open in their own Space's Projects drawer).
  const spaceIds = [...new Set([...planRows.map((p) => str(p.space_id)), ...taskRows.map((t) => str(t.space_id))].filter((v): v is string => !!v))]
  const slugRows = spaceIds.length ? await rows('space_slugs', () => db().from('spaces').select('id, slug').in('id', spaceIds)) : []
  const slugOf = new Map(slugRows.map((s) => [String(s.id), String(s.slug)]))

  const membersOf = new Map<string, string[]>()
  for (const m of allMembers) membersOf.set(String(m.plan_id), [...(membersOf.get(String(m.plan_id)) ?? []), String(m.profile_id)])

  const tasks: TeamTaskRow[] = taskRows.map((t) => ({
    id: String(t.id),
    title: String(t.title ?? 'To-do'),
    dueAt: str(t.due_at) ? dayKeyIn(null, new Date(String(t.due_at))) : null,
    assigneeId: String(t.assignee_profile_id),
    planId: str(t.plan_id),
    spaceSlug: slugOf.get(String(t.space_id)) ?? null,
  }))
  const plans: TeamPlanRow[] = planRows.map((p) => ({
    id: String(p.id),
    title: String(p.title ?? 'Project'),
    status: str(p.status),
    dueOn: str(p.due_on),
    kind: String(p.target_kind ?? 'general'),
    spaceSlug: slugOf.get(String(p.space_id)) ?? null,
    ownerId: str(p.owner_profile_id),
    memberIds: membersOf.get(String(p.id)) ?? [],
  }))
  const spaces: TeamSpaceRow[] = spaceRows.flatMap((s) => {
    const sp = (Array.isArray(s.spaces) ? s.spaces[0] : s.spaces) as Row | null
    return sp?.slug ? [{ profileId: String(s.profile_id), name: String(sp.name ?? sp.slug), slug: String(sp.slug), role: String(s.role) }] : []
  })
  const roles: TeamRoleRow[] = roleRows.map((r) => ({ profileId: String(r.profile_id), role: String(r.target) }))
  const astro = new Map<string, TeamAstro>()
  for (const r of prefRows) {
    const birth = r.birth_data && typeof r.birth_data === 'object' ? str((r.birth_data as Row).date) : null
    const a = teamAstro(parseStoredChart(r.natal_chart), birth, parseBirthSky(r.birth_sky))
    if (a) astro.set(String(r.profile_id), a)
  }

  return buildTeamBoard({ tags, people, tasks, plans, spaces, roles, astro, today: dayKeyIn(null, now) })
}

/** People who look like team but carry no tag yet: /build library role holders and the platform Spaces'
 *  own admins and editors. Offered on the page as one-tap adds; nobody is added without a tap. */
export async function loadTeamSuggestions(onTeam: ReadonlySet<string>): Promise<(TeamPersonRow & { why: string })[]> {
  const [grants, house] = await Promise.all([
    rows('suggest_library', () => db().from('build_access_grants').select('profile_id, target').eq('scope', 'role').limit(MAX)),
    rows('suggest_house', () => db().from('spaces').select('id').or('type.eq.root,slug.eq.hq')),
  ])
  const houseIds = house.map((h) => String(h.id))
  const root = houseIds.length
    ? await rows('suggest_spaces', () => db().from('space_members').select('profile_id, role').eq('status', 'active').in('role', TEAM_SPACE_ROLES).in('space_id', houseIds).limit(MAX))
    : []
  const why = new Map<string, string>()
  for (const g of grants) if (!onTeam.has(String(g.profile_id))) why.set(String(g.profile_id), `Library role: ${String(g.target)}`)
  for (const r of root) if (!onTeam.has(String(r.profile_id)) && !why.has(String(r.profile_id))) why.set(String(r.profile_id), `Frequency Space ${String(r.role)}`)
  const people = await readPeople([...why.keys()])
  // The Frequency house account and Vera are accounts, not people.
  return people.filter((p) => p.handle !== 'frequency' && p.handle !== 'moderation').map((p) => ({ ...p, why: why.get(p.id) ?? '' }))
}

/** Put someone on the team, or change their group and position. One member_tags row per person. */
export async function setTeamMember(profileId: string, group: TeamGroup, position: string, by: string): Promise<boolean> {
  const { error } = await db()
    .from('member_tags')
    .upsert(
      { profile_id: profileId, tag_key: TEAM_TAG, source: 'admin', assigned_by: by, expires_at: null, context: { group, position: position.trim() } },
      { onConflict: 'profile_id,tag_key' },
    )
  if (error) log.warn('team.set_failed', { db_error: error.message })
  return !error
}

/** Take someone off the team. Their CRM record, to-dos and projects stay as they are. */
export async function removeTeamMember(profileId: string): Promise<boolean> {
  const { error } = await db().from('member_tags').delete().eq('profile_id', profileId).eq('tag_key', TEAM_TAG)
  if (error) log.warn('team.remove_failed', { db_error: error.message })
  return !error
}

/** A profile id from an @handle or an email (the CRM's own contact book, then the profile). */
export async function findPerson(query: string): Promise<string | null> {
  const q = query.trim().replace(/^@/, '').toLowerCase()
  if (!q) return null
  if (q.includes('@')) {
    const data = await rows('find_email', () => db().from('contacts').select('profile_id').ilike('email', q).not('profile_id', 'is', null).limit(1))
    return str(data[0]?.profile_id)
  }
  const data = await rows('find_handle', () => db().from('profiles').select('id').eq('handle', q).limit(1))
  return str(data[0]?.id)
}
