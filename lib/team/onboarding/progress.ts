import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { log } from '@/lib/log'
import { isStaffRole, type StaffRole } from '@/lib/core/staff-roles'
import type { CommunityRole } from '@/lib/core/roles'
import type { BlockRow } from '@/lib/journeys/tree'
import { TEAM_TAG, readTeamContext } from '@/lib/team/team-core'
import { TEAM_ONBOARDING_CATEGORY, TRACKS, readPicks, tracksForPerson, type TrackSlug } from './contract'
import { personProgress, signInLanding, stuckFirst, type PersonProgress, type TeamOnboardingRow, type TrackFacts } from './progress-core'

// TEAM ONBOARDING PROGRESS, the read half (owner 2026-12-14, LIVE-3788). The pure model is ./progress-core.
//
// Reads with the service role: the tracks are private Journeys, and the Janitor's read crosses every teammate.
// UNLIKE the Team board, a failed read THROWS. A missing row here would read as "nothing assigned" or "not
// stuck", which is a wrong answer, not a thinner page. Each caller decides what a failure means: the page says
// so, and the sign-in landing logs it and leaves the destination alone.
//
// authz-delegated: getMyOnboarding takes the caller's own profile id from the session (app/(main)/team/onboarding
// and the two sign-in doors); loadTeamOnboarding is called only after the page has checked the viewer is the Janitor.

const db = () => createAdminClient()
const PAGE = 1000
const BLOCK_COLS = 'id, plan_id, parent_id, block_type, sort_order, title, required, est_minutes, practice_id'
const TRACK_SLUGS = TRACKS.map((t) => t.slug)

type Row = Record<string, unknown>
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

/** Every row of a read, in pages: the API caps one read at 1000 rows even for the service role (JRN-012). */
async function all(label: string, page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Row[]> {
  const out: Row[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) throw new Error(`team onboarding ${label}: ${error.message}`)
    const rows = (data ?? []) as Row[]
    out.push(...rows)
    if (rows.length < PAGE) return out
  }
}

interface TeamTag {
  profileId: string
  context: unknown
}

/** The track Journeys that exist, with their blocks. */
async function readTracks(): Promise<Map<TrackSlug, { planId: string; blocks: BlockRow[] }>> {
  const plans = await all('plans', (a, b) =>
    db().from('journey_plans').select('id, slug').eq('category', TEAM_ONBOARDING_CATEGORY).in('slug', TRACK_SLUGS).order('id').range(a, b),
  )
  const out = new Map<TrackSlug, { planId: string; blocks: BlockRow[] }>()
  const slugOf = new Map<string, TrackSlug>()
  for (const p of plans) {
    const slug = TRACK_SLUGS.find((s) => s === p.slug)
    if (!slug) continue
    slugOf.set(String(p.id), slug)
    out.set(slug, { planId: String(p.id), blocks: [] })
  }
  if (slugOf.size === 0) return out
  const items = await all('items', (a, b) => db().from('journey_plan_items').select(BLOCK_COLS).in('plan_id', [...slugOf.keys()]).order('id').range(a, b))
  for (const r of items) {
    const slug = slugOf.get(String(r.plan_id))
    if (!slug) continue
    out.get(slug)!.blocks.push({
      id: String(r.id),
      parent_id: str(r.parent_id),
      block_type: str(r.block_type) ?? 'lesson',
      sort_order: Number(r.sort_order ?? 0),
      title: str(r.title),
      required: (r.required as boolean | null) ?? true,
      est_minutes: (r.est_minutes as number | null) ?? null,
      practice_id: str(r.practice_id),
    })
  }
  return out
}

/** Progress for a set of teammates, keyed by profile id, plus each one's buddy id. */
async function progressFor(tags: readonly TeamTag[], now: Date): Promise<Map<string, { progress: PersonProgress; buddyId: string | null }>> {
  const out = new Map<string, { progress: PersonProgress; buddyId: string | null }>()
  const ids = tags.map((t) => t.profileId)
  if (ids.length === 0) return out

  const tracks = await readTracks()
  const planIds = [...tracks.values()].map((t) => t.planId)
  const slugOfPlan = new Map([...tracks.entries()].map(([slug, t]) => [t.planId, slug]))
  const none: Row[] = []
  const [staff, grants, people, enrollments, checkOffs] = await Promise.all([
    all('staff', (a, b) => db().from('team_members').select('profile_id, role').in('profile_id', ids).order('id').range(a, b)),
    all('library_roles', (a, b) => db().from('build_access_grants').select('profile_id, target').eq('scope', 'role').in('profile_id', ids).order('id').range(a, b)),
    all('people', (a, b) => db().from('profiles').select('id, community_role').in('id', ids).order('id').range(a, b)),
    planIds.length
      ? all('enrollments', (a, b) =>
          db().from('journey_enrollments').select('profile_id, plan_id, started_at, completed_at').in('profile_id', ids).in('plan_id', planIds).order('id').range(a, b),
        )
      : none,
    planIds.length
      ? all('check_offs', (a, b) =>
          db().from('journey_lesson_progress').select('profile_id, plan_id, item_id, completed_at').in('profile_id', ids).in('plan_id', planIds).order('id').range(a, b),
        )
      : none,
  ])

  const staffRole = new Map<string, StaffRole>()
  for (const r of staff) if (isStaffRole(str(r.role))) staffRole.set(String(r.profile_id), r.role as StaffRole)
  const buildRoles = new Map<string, string[]>()
  for (const g of grants) buildRoles.set(String(g.profile_id), [...(buildRoles.get(String(g.profile_id)) ?? []), String(g.target)])
  const communityRole = new Map(people.map((p) => [String(p.id), (str(p.community_role) as CommunityRole | null) ?? null]))

  for (const tag of tags) {
    const ctx = tag.context && typeof tag.context === 'object' ? (tag.context as Row) : {}
    const picks = readPicks(ctx.onboarding)
    const assigned = tracksForPerson(
      {
        group: readTeamContext(tag.context).group,
        staffRole: staffRole.get(tag.profileId) ?? null,
        buildRoles: buildRoles.get(tag.profileId) ?? [],
        communityRole: communityRole.get(tag.profileId) ?? null,
      },
      picks,
    )
    const facts: TrackFacts[] = assigned.map((slug) => {
      const track = tracks.get(slug)
      // A person can hold a solo and a Run enrollment for one Journey: a finished one wins, else the earliest.
      const mine = enrollments
        .filter((e) => String(e.profile_id) === tag.profileId && slugOfPlan.get(String(e.plan_id)) === slug)
        .sort((a, b) => String(a.started_at).localeCompare(String(b.started_at)))
      const enrollment = mine.find((e) => str(e.completed_at)) ?? mine[0] ?? null
      return {
        slug,
        blocks: track?.blocks ?? null,
        enrollment: enrollment ? { startedAt: String(enrollment.started_at), completedAt: str(enrollment.completed_at) } : null,
        done: checkOffs
          .filter((c) => String(c.profile_id) === tag.profileId && slugOfPlan.get(String(c.plan_id)) === slug)
          .map((c) => ({ itemId: String(c.item_id), at: String(c.completed_at) })),
      }
    })
    out.set(tag.profileId, { progress: personProgress(assigned, facts, now), buddyId: picks.buddy })
  }
  return out
}

interface Buddy {
  name: string
  handle: string | null
  avatarUrl: string | null
}

async function readPeople(ids: readonly string[]): Promise<Map<string, Buddy>> {
  if (ids.length === 0) return new Map()
  const rows = await all('names', (a, b) => db().from('profiles').select('id, display_name, handle, avatar_url').in('id', [...ids]).order('id').range(a, b))
  return new Map(
    rows.map((p) => {
      const handle = str(p.handle)
      return [String(p.id), { name: str(p.display_name)?.trim() || (handle ? `@${handle}` : 'Member'), handle, avatarUrl: str(p.avatar_url) }]
    }),
  )
}

/** The caller's own onboarding. `onTeam` false = no live team tag, so there is nothing to show. Throws on a failed read. */
export async function getMyOnboarding(profileId: string, now: Date = new Date()): Promise<{ onTeam: false } | { onTeam: true; progress: PersonProgress; buddy: Buddy | null }> {
  const tags = await all('my_tag', (a, b) =>
    db().from('member_tags').select('profile_id, context').eq('tag_key', TEAM_TAG).eq('profile_id', profileId).is('expires_at', null).order('id').range(a, b),
  )
  if (tags.length === 0) return { onTeam: false }
  const mine = (await progressFor([{ profileId, context: tags[0].context }], now)).get(profileId)
  if (!mine) throw new Error('team onboarding: no progress computed for the caller')
  const buddy = mine.buddyId ? ((await readPeople([mine.buddyId])).get(mine.buddyId) ?? null) : null
  return { onTeam: true, progress: mine.progress, buddy }
}

/** Every teammate with an account, most days stuck first. For the Janitor only. Throws on a failed read. */
export async function loadTeamOnboarding(now: Date = new Date()): Promise<TeamOnboardingRow[]> {
  const tagRows = await all('tags', (a, b) => db().from('member_tags').select('profile_id, context').eq('tag_key', TEAM_TAG).is('expires_at', null).order('id').range(a, b))
  const tags = tagRows.map((r) => ({ profileId: String(r.profile_id), context: r.context }))
  const [progress, people] = await Promise.all([progressFor(tags, now), readPeople(tags.map((t) => t.profileId))])
  return stuckFirst(
    tags.flatMap((t) => {
      const p = progress.get(t.profileId)
      const who = people.get(t.profileId)
      return p && who ? [{ profileId: t.profileId, ...who, progress: p.progress }] : []
    }),
  )
}

/** Where a plain sign-in should land for this person, or null to leave the destination alone (see
 *  signInLanding). Never throws: sign-in must not fail on this read. A failure is logged as an error, so a
 *  teammate who silently stopped landing on onboarding shows up in the logs instead of nowhere. */
export async function onboardingSignInLanding(profileId: string, asked: { hasExplicitNext: boolean; claimLanding: boolean }): Promise<string | null> {
  // An asked-for destination wins whatever the read says, so do not spend the read on it.
  if (signInLanding({ ...asked, stage: 'core' }) === null) return null
  try {
    const mine = await getMyOnboarding(profileId)
    return signInLanding({ ...asked, stage: mine.onTeam ? mine.progress.stage : null })
  } catch (err) {
    log.error('team_onboarding.sign_in_landing_failed', { error: err instanceof Error ? err.message : String(err) })
    return null
  }
}
