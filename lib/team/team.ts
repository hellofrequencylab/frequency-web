import 'server-only'
import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { log } from '@/lib/log'
import { dayKeyIn } from '@/lib/calendar/day-grid-nav'
import { parseStoredChart } from '@/lib/astrology/chart-data'
import { parseBirthSky } from '@/lib/astrology/sky-data'
import { chartResonanceMembersOn } from '@/lib/resonance/chart-flag'
import { isTeamChartVisible } from './chart-visibility'
import {
  DEAL_KIND,
  PENDING_PREFIX,
  TEAM_TAG,
  buildTeamBoard,
  teamAstro,
  type TeamAstro,
  type TeamBoard,
  type TeamCard,
  type TeamGroup,
  type TeamPlanRow,
  type TeamPersonRow,
  type TeamRoleRow,
  type TeamSpaceRow,
  type TeamTaskRow,
} from './team-core'
import { ONBOARDING_KEY, carriedOnboarding } from './onboarding/assign'
import { OPEN_TASK_STATUSES } from '@/lib/crm/tasks-core'
import { mergeWhoHits, whoTerm, type TeamWhoOption, type WhoProfileRow } from './who-search'
import { projectChemistry, type ProjectChemistry } from './project-chemistry'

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
/** Deals are read as ids only, to count (the API's row cap); the pipeline can run long. */
const DEAL_MAX = 1000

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

// ── Teammates with no account yet (owner 2026-12-13: "put a staff profile on the Team page for her") ──
//
// Someone put on the Team before they sign up is their CRM contact, with contacts.meta.team = { group,
// position, birth? }. Nothing emails them: the contact keeps consent 'unknown' and joins no list. When they sign
// up with that email the profiles_sync_contact trigger links the contact, and the next board read moves them
// onto the normal path: the team tag, and (only when they have no match settings yet) the birth details they
// were added with, so their own chart shows. The meta.team block is then cleared from the contact.

const teamMeta = (meta: unknown): Row | null => {
  const t = meta && typeof meta === 'object' ? (meta as Row).team : null
  return t && typeof t === 'object' && !Array.isArray(t) ? (t as Row) : null
}
const objOrNull = (v: unknown): Row | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : null)

/** The onboarding block of a context, as a spread: a writer of group and position never drops the picks. */
const keepOnboarding = (ctx: unknown): Row => {
  const block = carriedOnboarding(ctx)
  return block ? { [ONBOARDING_KEY]: block } : {}
}

/**
 * Put a person on the Team from a pending teammate's block: the team tag (group, position, onboarding picks)
 * and, only when they keep no match settings of their own yet, the birth details they were added with.
 * Used when their sign-up links the contact (promoteLinked) and when they arrive through their onboarding
 * link (LIVE-3787). Returns false when the tag could not be written.
 */
export async function grantTeamFromBlock(profileId: string, team: Record<string, unknown>): Promise<boolean> {
  const { error } = await db().from('member_tags').upsert(
    // The Janitor's onboarding picks (LIVE-3786) ride along from the pending contact onto the tag.
    { profile_id: profileId, tag_key: TEAM_TAG, source: 'admin', assigned_by: null, expires_at: null, context: { group: str(team.group) ?? 'collaborator', position: str(team.position) ?? '', ...keepOnboarding(team) } as never },
    { onConflict: 'profile_id,tag_key' },
  )
  if (error) {
    log.warn('team.promote_failed', { db_error: error.message })
    return false
  }
  // The photo they were added with becomes their profile photo, only when they have not set their own.
  const photo = str(team.avatar_url)
  if (photo) {
    const { error: photoError } = await db().from('profiles').update({ avatar_url: photo }).eq('id', profileId).is('avatar_url', null)
    if (photoError) log.warn('team.promote_photo_failed', { db_error: photoError.message })
  }
  const birth = objOrNull(team.birth)
  if (birth) {
    // ignoreDuplicates: a member who already keeps their own match settings is never overwritten.
    const prefs = db() as unknown as { from: (t: string) => { upsert: (r: Row, o: Row) => PromiseLike<{ error: { message: string } | null }> } }
    const res = await prefs.from('member_match_prefs').upsert(
      { profile_id: profileId, astrology_opt_in: birth.astrology_opt_in !== false, birth_data: birth.birth_data ?? null, natal_chart: birth.natal_chart ?? null, birth_sky: birth.birth_sky ?? null },
      { onConflict: 'profile_id', ignoreDuplicates: true },
    )
    if (res.error) log.warn('team.promote_birth_failed', { db_error: res.error.message })
  }
  return true
}

async function promoteLinked(row: Row, team: Row): Promise<void> {
  if (!(await grantTeamFromBlock(String(row.profile_id), team))) return
  const rest = { ...(objOrNull(row.meta) ?? {}) }
  delete rest.team
  await db().from('contacts').update({ meta: rest as never }).eq('id', String(row.id))
}

async function readPendingTeam(): Promise<{ tags: { profileId: string; context: unknown }[]; people: TeamPersonRow[]; astro: Map<string, TeamAstro> }> {
  const data = await rows('pending', () => db().from('contacts').select('id, email, display_name, profile_id, meta').not('meta->team', 'is', null).limit(MAX))
  const out = { tags: [] as { profileId: string; context: unknown }[], people: [] as TeamPersonRow[], astro: new Map<string, TeamAstro>() }
  for (const r of data) {
    const team = teamMeta(r.meta)
    if (!team) continue
    if (str(r.profile_id)) {
      await promoteLinked(r, team)
      continue
    }
    const id = `${PENDING_PREFIX}${String(r.id)}`
    out.tags.push({ profileId: id, context: { group: team.group, position: team.position } })
    out.people.push({ id, name: str(r.display_name)?.trim() || String(r.email ?? 'New teammate'), handle: null, avatarUrl: str(team.avatar_url), lastSeenAt: null })
    const birth = objOrNull(team.birth)
    const date = str(objOrNull(birth?.birth_data)?.date)
    // A teammate with no account is read unless an admin turned their astrology off (LIVE-4095).
    const a = birth && birth.astrology_opt_in !== false ? teamAstro(parseStoredChart(birth.natal_chart), date, parseBirthSky(birth.birth_sky)) : null
    if (a) out.astro.set(id, a)
  }
  return out
}

/** Put someone with no account yet on the Team: their CRM contact in the Frequency root Space carries the
 *  team block. Returns false when the email already belongs to a member (add them by @handle instead). */
export async function setPendingTeammate(email: string, group: TeamGroup, position: string, name: string | null = null): Promise<boolean> {
  const e = email.trim().toLowerCase()
  const root = await rows('root_space', () => db().from('spaces').select('id').eq('type', 'root').limit(1))
  const spaceId = str(root[0]?.id)
  if (!spaceId) return false
  const found = await rows('pending_find', () => db().from('contacts').select('id, profile_id, meta').eq('space_id', spaceId).ilike('email', e).limit(1))
  const prior = objOrNull(found[0]?.meta) ?? {}
  // Adding back someone who was taken off restores what they were added with (birth details included).
  const team = { ...(objOrNull(prior.team_removed) ?? {}), ...(teamMeta(prior) ?? {}), group, position: position.trim() }
  if (found[0]) {
    if (str(found[0].profile_id)) return false
    const rest: Row = { ...prior, team }
    delete rest.team_removed
    const { error } = await db().from('contacts').update({ meta: rest as never }).eq('id', String(found[0].id))
    return !error
  }
  const { error } = await db().from('contacts').insert({ space_id: spaceId, email: e, display_name: name, source: 'team', meta: { team } as never })
  if (error) log.warn('team.pending_add_failed', { db_error: error.message })
  return !error
}

/** Change or clear the team block on a pending teammate's contact. */
export async function updatePendingTeammate(contactId: string, change: { group: TeamGroup; position: string } | null): Promise<boolean> {
  const found = await rows('pending_get', () => db().from('contacts').select('meta').eq('id', contactId).is('profile_id', null).limit(1))
  if (!found[0]) return false
  const meta = { ...(objOrNull(found[0].meta) ?? {}) }
  if (change) meta.team = { ...(objOrNull(meta.team_removed) ?? {}), ...(teamMeta(meta) ?? {}), group: change.group, position: change.position.trim() }
  // Taking a pending teammate off keeps what they were added with (birth details included) under
  // team_removed, so adding the same email again restores them. Nothing is lost to a stray tap.
  else if (meta.team) meta.team_removed = meta.team
  if (change) delete meta.team_removed
  else delete meta.team
  const { error } = await db().from('contacts').update({ meta: meta as never }).eq('id', contactId)
  return !error
}

/** The whole board: every tagged teammate with their to-dos, projects and connections, then anyone on the
 *  Team who has no account yet. */
/** The board plus each charted teammate's sky, for the dashboard's wiring and support reads. */
export async function loadTeamBoard(now?: Date): Promise<{ board: TeamBoard; astro: ReadonlyMap<string, TeamAstro> }> {
  return now ? loadBoard(now) : boardThisRequest()
}

/** One board read per request when no clock is passed: the onboarding roster and its buddy suggestions, or a
 *  project page, share it instead of reading the Team twice. */
const boardThisRequest = cache(() => loadBoard(new Date()))

/** The Team chemistry panel for one project (Birth Chart Resonance T1): the teammates on it, its wiring, its
 *  pairs and the best partners to bring in. `onProject` is the owner and every to-do holder. Null when no one on
 *  the project is on the Team. The caller gates it to platform staff, the same people who read /admin/team. */
export async function loadProjectChemistry(onProject: readonly (string | null)[]): Promise<ProjectChemistry | null> {
  if (!onProject.some(Boolean)) return null
  const { board, astro } = await loadTeamBoard()
  return projectChemistry(board, astro, onProject)
}

/** One pair for the Work match page: both cards (to-dos, position, chart line) and both charts. Null when
 *  either id is not on the Team. */
export async function loadTeamPair(aId: string, bId: string, now: Date = new Date()): Promise<{ a: TeamCard; b: TeamCard; astroA: TeamAstro | null; astroB: TeamAstro | null } | null> {
  if (aId === bId) return null
  const { board, astro } = await loadBoard(now)
  const a = board.cards.find((c) => c.id === aId)
  const b = board.cards.find((c) => c.id === bId)
  return a && b ? { a, b, astroA: astro.get(a.id) ?? null, astroB: astro.get(b.id) ?? null } : null
}

/** One teammate's deep page: their card, their chart, and every pair they are in, strongest first. */
export async function loadTeamPerson(id: string, now: Date = new Date()): Promise<{ card: TeamCard; astro: TeamAstro | null; pairs: TeamBoard['pairs'] } | null> {
  const { board, astro } = await loadBoard(now)
  const card = board.cards.find((c) => c.id === id)
  return card ? { card, astro: astro.get(card.id) ?? null, pairs: board.pairs.filter((p) => p.a === id || p.b === id) } : null
}

/** The plain facts a teammate's profile shows beside their work: how to reach them and what they got done.
 *  Birth time and place are never read here; the birthday comes from the chart's date on the page. */
type TeamDetails = {
  email: string | null
  phone: string | null
  city: string | null
  timeZone: string | null
  website: string | null
  joinedAt: string | null
  /** To-dos they finished in the last 30 days. */
  doneLast30: number
  /** Their resume, as a link signed for ten minutes. Admin pages only. */
  resume: { name: string; url: string } | null
}

export async function loadTeamDetails(id: string, now: Date = new Date()): Promise<TeamDetails> {
  const empty: TeamDetails = { email: null, phone: null, city: null, timeZone: null, website: null, joinedAt: null, doneLast30: 0, resume: null }
  if (id.startsWith(PENDING_PREFIX)) {
    const c = await rows('details_pending', () => db().from('contacts').select('email, meta').eq('id', id.slice(PENDING_PREFIX.length)).limit(1))
    return { ...empty, email: str(c[0]?.email), resume: await resumeLink(c[0]?.meta) }
  }
  const since = new Date(now.getTime() - 30 * 86_400_000).toISOString()
  const [p, c, done] = await Promise.all([
    rows('details_profile', () => db().from('profiles').select('phone, city, home_label, home_timezone, website, created_at').eq('id', id).limit(1)),
    rows('details_contact', () => db().from('contacts').select('email, meta').eq('profile_id', id).not('email', 'is', null).limit(5)),
    rows('details_done', () => db().from('crm_tasks').select('id').eq('status', 'done').eq('assignee_profile_id', id).gte('completed_at', since).limit(MAX)),
  ])
  const r = p[0] ?? {}
  const filed = c.find((x) => objOrNull(objOrNull(x.meta)?.team_files)) ?? null
  return {
    email: str(c[0]?.email),
    phone: str(r.phone),
    city: str(r.home_label) ?? str(r.city),
    timeZone: str(r.home_timezone),
    website: str(r.website),
    joinedAt: str(r.created_at),
    doneLast30: done.length,
    resume: filed ? await resumeLink(filed.meta) : null,
  }
}

// ── Private team files (owner 2026-12-14: "Put Emily's Resume in her file") ──
// A resume lives in the PRIVATE library-files bucket (it takes PDFs; library-private takes images only) under team-files/<contact id>/, named on the CRM contact as
// contacts.meta.team_files = { resume_path, resume_name }. It sits beside meta.team, not in it, so it survives the
// move onto a real account. Only /admin/team reads it, and only as a link signed for ten minutes.
const TEAM_FILES_BUCKET = 'library-files'
const RESUME_TTL_SECONDS = 600

/** The CRM contact that holds a teammate's files: their own contact row when they have no account yet,
 *  else the contact linked to their account. */
async function filesContact(id: string): Promise<Row | null> {
  const q = id.startsWith(PENDING_PREFIX)
    ? db().from('contacts').select('id, meta').eq('id', id.slice(PENDING_PREFIX.length)).limit(1)
    : db().from('contacts').select('id, meta').eq('profile_id', id).order('created_at', { ascending: true }).limit(1)
  const { data, error } = await q
  if (error) log.warn('team.files_contact_failed', { db_error: error.message })
  return (data?.[0] as Row | undefined) ?? null
}

/** Keep a teammate's resume in the private bucket, replacing any earlier one. False when there is nowhere to file it. */
export async function saveTeamResume(id: string, file: File): Promise<boolean> {
  const contact = await filesContact(id)
  if (!contact) return false
  const path = `team-files/${String(contact.id)}/resume.pdf`
  const up = await db().storage.from(TEAM_FILES_BUCKET).upload(path, file, { contentType: 'application/pdf', upsert: true })
  if (up.error) {
    log.warn('team.resume_upload_failed', { error: up.error.message })
    return false
  }
  const meta = { ...(objOrNull(contact.meta) ?? {}) }
  meta.team_files = { ...(objOrNull(meta.team_files) ?? {}), resume_path: path, resume_name: file.name.slice(0, 120) || 'Resume' }
  const { error } = await db().from('contacts').update({ meta: meta as never }).eq('id', String(contact.id))
  if (error) log.warn('team.resume_meta_failed', { db_error: error.message })
  return !error
}

/** Set the photo of a teammate with no account yet (a member sets their own). */
export async function saveTeamPhoto(id: string, file: File): Promise<boolean> {
  if (!id.startsWith(PENDING_PREFIX)) return false
  const contact = await filesContact(id)
  const team = contact ? teamMeta(contact.meta) : null
  if (!contact || !team) return false
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `team/${String(contact.id)}-${Date.now()}.${ext}`
  const up = await db().storage.from('avatars').upload(path, file, { contentType: file.type, upsert: true })
  if (up.error) {
    log.warn('team.photo_upload_failed', { error: up.error.message })
    return false
  }
  const url = db().storage.from('avatars').getPublicUrl(path).data.publicUrl
  const meta = { ...(objOrNull(contact.meta) ?? {}), team: { ...team, avatar_url: url } }
  const { error } = await db().from('contacts').update({ meta: meta as never }).eq('id', String(contact.id))
  if (error) log.warn('team.photo_meta_failed', { db_error: error.message })
  return !error
}

async function resumeLink(meta: unknown): Promise<{ name: string; url: string } | null> {
  const files = objOrNull(objOrNull(meta)?.team_files)
  const path = str(files?.resume_path)
  if (!path || !path.startsWith('team-files/')) return null
  const { data, error } = await db().storage.from(TEAM_FILES_BUCKET).createSignedUrl(path, RESUME_TTL_SECONDS)
  if (error || !data?.signedUrl) {
    log.warn('team.resume_sign_failed', { error: error?.message ?? 'no url' })
    return null
  }
  return { name: str(files?.resume_name) ?? 'Resume', url: data.signedUrl }
}

async function loadBoard(now: Date): Promise<{ board: TeamBoard; astro: ReadonlyMap<string, TeamAstro> }> {
  const pending = await readPendingTeam()
  const tags = await readTeamTags()
  const ids = [...new Set(tags.map((t) => t.profileId))]
  if (ids.length === 0) return { board: buildTeamBoard({ tags: pending.tags, people: pending.people, tasks: [], plans: [], spaces: [], roles: [], astro: pending.astro, today: dayKeyIn(null, now) }), astro: pending.astro }

  const [people, taskRows, ownedPlans, memberRows, spaceRows, roleRows, prefRows] = await Promise.all([
    readPeople(ids),
    rows('tasks', () => db().from('crm_tasks').select('id, title, due_at, assignee_profile_id, plan_id, space_id').in('status', OPEN_TASK_STATUSES).in('assignee_profile_id', ids).limit(MAX)),
    // Sales Deals (client projects) are read apart, ids only, so hundreds of them never crowd out real work.
    rows('plans_owned', () => db().from('space_plans').select('id, title, status, due_on, target_kind, space_id, owner_profile_id').is('archived_at', null).or(`target_kind.is.null,target_kind.neq.${DEAL_KIND}`).in('owner_profile_id', ids).limit(MAX)),
    rows('plan_members', () => db().from('space_plan_members').select('plan_id, profile_id').in('profile_id', ids).limit(MAX)),
    rows('spaces', () => db().from('space_members').select('profile_id, role, spaces(name, slug)').eq('status', 'active').in('role', TEAM_SPACE_ROLES).in('profile_id', ids).limit(MAX)),
    rows('library_roles', () => db().from('build_access_grants').select('profile_id, target').eq('scope', 'role').in('profile_id', ids).limit(MAX)),
    // Astrology only for members who opted in on their own match settings (ADR-419); romance_mode is never read.
    rows('astrology', () => db().from('member_match_prefs').select('profile_id, birth_data, natal_chart, birth_sky').eq('astrology_opt_in', true).in('profile_id', ids)),
  ])

  // Deals they own (to count), and which of their to-dos sit on a Deal (any owner), so neither inflates Team work.
  const taskPlanIds = [...new Set(taskRows.map((t) => str(t.plan_id)).filter((v): v is string => !!v))]
  const [dealRows, taskDealRows] = await Promise.all([
    rows('deals_owned', () => db().from('space_plans').select('id, status, owner_profile_id').is('archived_at', null).eq('target_kind', DEAL_KIND).in('owner_profile_id', ids).limit(DEAL_MAX)),
    taskPlanIds.length ? rows('task_deals', () => db().from('space_plans').select('id').eq('target_kind', DEAL_KIND).in('id', taskPlanIds.slice(0, MAX))) : Promise.resolve([]),
  ])
  const dealPlanIds = new Set(taskDealRows.map((r) => String(r.id)))

  // Projects a teammate collaborates on but does not own, then every collaborator on all of them.
  const ownedIds = new Set(ownedPlans.map((p) => String(p.id)))
  const extraIds = [...new Set(memberRows.map((m) => String(m.plan_id)).filter((id) => !ownedIds.has(id)))]
  const [extraPlans, allMembers] = await Promise.all([
    extraIds.length ? rows('plans_shared', () => db().from('space_plans').select('id, title, status, due_on, target_kind, space_id, owner_profile_id').is('archived_at', null).or(`target_kind.is.null,target_kind.neq.${DEAL_KIND}`).in('id', extraIds)) : Promise.resolve([]),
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
    onDeal: !!str(t.plan_id) && dealPlanIds.has(String(t.plan_id)),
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
  for (const d of dealRows) {
    plans.push({ id: String(d.id), title: 'Deal', status: str(d.status), dueOn: null, kind: DEAL_KIND, spaceSlug: null, ownerId: str(d.owner_profile_id), memberIds: [] })
  }
  const spaces: TeamSpaceRow[] = spaceRows.flatMap((s) => {
    const sp = (Array.isArray(s.spaces) ? s.spaces[0] : s.spaces) as Row | null
    return sp?.slug ? [{ profileId: String(s.profile_id), name: String(sp.name ?? sp.slug), slug: String(sp.slug), role: String(s.role) }] : []
  })
  const roles: TeamRoleRow[] = roleRows.map((r) => ({ profileId: String(r.profile_id), role: String(r.target) }))
  const astro = new Map<string, TeamAstro>()
  for (const r of prefRows) {
    // The query already requires personal use. The Team grant can be withdrawn independently.
    if (!isTeamChartVisible(true, r.birth_data)) continue
    const birth = r.birth_data && typeof r.birth_data === 'object' ? str((r.birth_data as Row).date) : null
    const a = teamAstro(parseStoredChart(r.natal_chart), birth, parseBirthSky(r.birth_sky))
    if (a) astro.set(String(r.profile_id), a)
  }

  for (const [id, a] of pending.astro) astro.set(id, a)
  return { board: buildTeamBoard({ tags: [...tags, ...pending.tags], people: [...people, ...pending.people], tasks, plans, spaces, roles, astro, today: dayKeyIn(null, now) }), astro }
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
  // Changing a group or position keeps the Janitor's onboarding picks on the same tag (LIVE-3786).
  const prior = await rows('tag_get', () => db().from('member_tags').select('context').eq('profile_id', profileId).eq('tag_key', TEAM_TAG).limit(1))
  const { error } = await db()
    .from('member_tags')
    .upsert(
      { profile_id: profileId, tag_key: TEAM_TAG, source: 'admin', assigned_by: by, expires_at: null, context: { group, position: position.trim(), ...keepOnboarding(prior[0]?.context) } as never },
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

// ── Birth details on a team profile (owner 2026-12-16: "a way to enter / edit a birth chart in a team profile") ──
// PRIVATE: only the person (on /team) and an admin (on /admin/team/person/<id>) ever read these. A member's details
// live on their own member_match_prefs row (the same row their match settings use); a teammate with no account
// keeps them on their CRM contact as meta.team.birth, which moves onto their account when they sign up.
// authz-delegated: every caller is app/(main)/team/birth-actions.ts or a page that checked the viewer first.

type TeamBirthDetails = {
  optIn: boolean
  restricted?: boolean
  about?: boolean
  date: string
  time: string
  place: { label: string; lat: number; lng: number } | null
}

const EMPTY_BIRTH: TeamBirthDetails = { optIn: false, date: '', time: '', place: null }

function birthDetailsFrom(optIn: boolean, data: unknown): TeamBirthDetails {
  const b = objOrNull(data)
  const p = objOrNull(b?.place)
  const lat = typeof p?.lat === 'number' ? p.lat : null
  const lng = typeof p?.lng === 'number' ? p.lng : null
  return {
    optIn,
    about: b?.timeConfidence === 'about',
    date: str(b?.date) ?? '',
    time: str(b?.time) ?? '',
    place: p && str(p.label) && lat !== null && lng !== null ? { label: String(p.label), lat, lng } : null,
  }
}

type PrefsDb = {
  from: (t: string) => {
    select: (c: string) => { eq: (k: string, v: string) => { limit: (n: number) => PromiseLike<{ data: Row[] | null; error: { message: string } | null }> } }
    upsert: (r: Row, o: Row) => PromiseLike<{ error: { message: string } | null }>
  }
}
const prefsDb = () => db() as unknown as PrefsDb

/** One teammate's birth details, for the editor only. */
export async function readTeamBirth(id: string, viewer: string): Promise<TeamBirthDetails> {
  if (id.startsWith(PENDING_PREFIX)) {
    const c = await rows('birth_pending', () => db().from('contacts').select('meta').eq('id', id.slice(PENDING_PREFIX.length)).is('profile_id', null).limit(1))
    const birth = objOrNull(teamMeta(c[0]?.meta)?.birth)
    return birth ? birthDetailsFrom(birth.astrology_opt_in !== false, birth.birth_data) : EMPTY_BIRTH
  }
  const r = await rows('birth_member', () => prefsDb().from('member_match_prefs').select('astrology_opt_in, birth_data').eq('profile_id', id).limit(1))
  if (!r[0]) return EMPTY_BIRTH
  const visible = isTeamChartVisible(r[0].astrology_opt_in === true, r[0].birth_data)
  // Never serialize a private birth record into another person's form, even a Team administrator's.
  if (id !== viewer && !visible) return { ...EMPTY_BIRTH, restricted: true }
  return birthDetailsFrom(visible, r[0].birth_data)
}

/** Is this id on the Team: a live team tag, or a pending teammate's contact. */
export async function isTeamTarget(id: string): Promise<boolean> {
  if (id.startsWith(PENDING_PREFIX)) {
    const c = await rows('birth_target_pending', () => db().from('contacts').select('meta').eq('id', id.slice(PENDING_PREFIX.length)).is('profile_id', null).limit(1))
    return teamMeta(c[0]?.meta) !== null
  }
  const t = await rows('birth_target', () => db().from('member_tags').select('profile_id').eq('tag_key', TEAM_TAG).eq('profile_id', id).is('expires_at', null).limit(1))
  return t.length > 0
}

/** Team sharing can be withdrawn without deleting a private chart. Removing details clears all chart switches. */
export async function writeTeamBirth(
  id: string,
  optIn: boolean,
  record: { birth_data: unknown; natal_chart: unknown; birth_sky: unknown } | null,
  viewer: string,
): Promise<boolean> {
  if (id.startsWith(PENDING_PREFIX)) {
    const contactId = id.slice(PENDING_PREFIX.length)
    const c = await rows('birth_write_pending', () => db().from('contacts').select('meta').eq('id', contactId).is('profile_id', null).limit(1))
    const meta = { ...(objOrNull(c[0]?.meta) ?? {}) }
    const team = teamMeta(meta)
    if (!team) return false
    const next: Row = { ...team }
    if (record) next.birth = { ...record, astrology_opt_in: optIn }
    else delete next.birth
    meta.team = next
    const { error } = await db().from('contacts').update({ meta: meta as never }).eq('id', contactId)
    if (error) log.warn('team.birth_write_failed', { db_error: error.message })
    return !error
  }
  const { data: current, error: readError } = await db().from('member_match_prefs')
    .select('astrology_opt_in, birth_data, updated_at').eq('profile_id', id).maybeSingle()
  if (readError) return false
  if (viewer !== id && current && !isTeamChartVisible(current.astrology_opt_in, current.birth_data)) return false
  const patch = {
    profile_id: id,
    astrology_opt_in: !!record && (optIn || current?.astrology_opt_in === true),
    birth_data: record ? { ...objOrNull(record.birth_data), teamSharing: optIn ? 'shared' : 'private' } : null,
    natal_chart: (record?.natal_chart ?? null) as never,
    birth_sky: (record?.birth_sky ?? null) as never,
    ...(!record && { housing_chart_opt_in: false }),
    ...(!record && chartResonanceMembersOn() && { chart_resonance_opt_in: false, chart_public: false }),
    updated_at: new Date().toISOString(),
  }
  if (viewer === id) {
    const { error } = await prefsDb().from('member_match_prefs').upsert(patch, { onConflict: 'profile_id' })
    if (error) log.warn('team.birth_write_failed', { db_error: error.message })
    return !error
  }
  // An administrator cannot overwrite a withdrawal that arrived while editing.
  const edits = { ...patch, birth_data: patch.birth_data as never }
  const table = db().from('member_match_prefs')
  const result = current
    ? await table.update(edits).eq('profile_id', id).eq('updated_at', current.updated_at).select('profile_id').maybeSingle()
    : await table.insert(edits).select('profile_id').maybeSingle()
  if (result.error) log.warn('team.birth_write_failed', { db_error: result.error.message })
  return !result.error && result.data?.profile_id === id
}

/** People to offer in the "Add someone" Who box as the admin types: by name, @handle or email (owner 2026-12-16).
 *  Account holders first; root-Space contacts with no account come after, since they can join as a CRM contact. */
export async function searchTeamPeople(raw: string): Promise<TeamWhoOption[]> {
  const term = whoTerm(raw)
  if (!term) return []
  const like = `%${term}%`
  const [byName, byEmail, root] = await Promise.all([
    rows('who_profiles', () =>
      db().from('profiles').select('id, handle, display_name, avatar_url').or(`handle.ilike."${like}",display_name.ilike."${like}"`).is('suspended_at', null).limit(20),
    ),
    rows('who_contacts', () => db().from('contacts').select('email, display_name, profile_id, space_id').ilike('email', like).limit(30)),
    rows('root_space', () => db().from('spaces').select('id').eq('type', 'root').limit(1)),
  ])
  const rootId = str(root[0]?.id)
  const viaEmail = [...new Set(byEmail.map((c) => str(c.profile_id)).filter((v): v is string => !!v))].filter((id) => !byName.some((p) => p.id === id))
  const extra = viaEmail.length
    ? await rows('who_profiles_by_email', () => db().from('profiles').select('id, handle, display_name, avatar_url').in('id', viaEmail).is('suspended_at', null))
    : []
  const profileRows = [...byName, ...extra]
  const ids = profileRows.map((p) => String(p.id))
  const [emails, tags] = ids.length
    ? await Promise.all([
        rows('who_emails', () => db().from('contacts').select('profile_id, email').in('profile_id', ids).not('email', 'is', null).limit(100)),
        rows('who_team', () => db().from('member_tags').select('profile_id').eq('tag_key', TEAM_TAG).is('expires_at', null).in('profile_id', ids)),
      ])
    : [[], []]
  const emailOf = new Map<string, string>()
  for (const e of emails) {
    const id = str(e.profile_id)
    const mail = str(e.email)
    if (id && mail && !emailOf.has(id)) emailOf.set(id, mail)
  }
  const profiles: WhoProfileRow[] = profileRows.map((p) => ({
    id: String(p.id),
    handle: str(p.handle),
    name: str(p.display_name),
    avatarUrl: str(p.avatar_url),
    email: emailOf.get(String(p.id)) ?? null,
  }))
  const pending = byEmail
    .filter((c) => !str(c.profile_id) && rootId && str(c.space_id) === rootId && str(c.email))
    .map((c) => ({ email: String(c.email), name: str(c.display_name) }))
  return mergeWhoHits({ term, profiles, pending, teamIds: new Set(tags.map((t) => String(t.profile_id))) })
}
