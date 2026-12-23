// What a removal from a Circle means outside the Circle's own pages (migration
// 20270402040000_circle_member_removals.sql). The database refuses every one of these on its own;
// these are the app-side twins for the paths that write on the service role, where RLS never runs.
//
// Every helper takes the caller's client rather than making one, so the service-role surface stays
// where it already was. FAIL-CLOSED on a read error, except that a database without the proposed
// table reads as "nobody was removed", so this code is safe to ship before the migration.
import { runsCircle } from './post-audience'

/** The one sentence a removed person gets at a door. Plain, and it names who can change it. */
export const CIRCLE_REMOVED_MESSAGE = 'This Circle is not open to you. Ask its Host.'

/** The membership trigger's refusal (refuse_removed_circle_member). */
export function isCircleRemovedRaise(error: { code?: string; message?: string } | null | undefined): boolean {
  return error?.code === 'P0001' && (error.message ?? '').includes('circle_removed')
}

// Any Supabase client. The new table and functions postdate the generated types, so every read here
// goes through the untyped seam (ADR-246) below.
type Db = object
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const untyped = (db: Db) => db as unknown as { from: (t: string) => any; rpc: (fn: string, args: Record<string, unknown>) => any }

function isMissingTable(error: { code?: string } | null | undefined): boolean {
  return error?.code === '42P01' || error?.code === 'PGRST205'
}

/** Was this person removed from this Circle? */
export async function isRemovedFromCircle(db: Db, circleId: string, profileId: string): Promise<boolean> {
  try {
    const { data, error } = await untyped(db)
      .from('circle_removals')
      .select('profile_id')
      .eq('circle_id', circleId)
      .eq('profile_id', profileId)
      .maybeSingle()
    if (error) return !isMissingTable(error)
    return !!data
  } catch {
    return true
  }
}

/**
 * Does this person hold a place in the scope a post is aimed at? Twin of
 * private.holds_place_in_scope: true for anything that is not a CLOSED Circle; inside a closed
 * Circle, only whoever runs it (its Host, a steward of the Space that owns it) or an active member.
 */
export async function holdsPlaceInCircleScope(db: Db, scopeId: string, profileId: string): Promise<boolean> {
  try {
    const { data: circle, error } = await untyped(db)
      .from('circles')
      .select('id, access, host_id')
      .eq('id', scopeId)
      .maybeSingle()
    if (error) return false
    if (!circle) return true
    const row = circle as { access?: string | null; host_id?: string | null }
    if ((row.access ?? 'open') === 'open' || row.host_id === profileId) return true
    // Running the Circle is a place in it (private.holds_place_in_scope since 20270402040200).
    if (await runsCircle(db, scopeId, profileId)) return true
    const { data: membership } = await untyped(db)
      .from('memberships')
      .select('id')
      .eq('circle_id', scopeId)
      .eq('profile_id', profileId)
      .eq('status', 'active')
      .maybeSingle()
    return !!membership
  } catch {
    return false
  }
}

/**
 * May this person answer (going, maybe, waitlist, more guests) this event? Twin of
 * private.can_answer_event: a members-only Circle gathering needs a place in the Circle, or the
 * event's own host or an accepted Co Host. Withdrawing is never asked about.
 */
export async function canAnswerCircleEvent(db: Db, eventId: string, profileId: string): Promise<boolean> {
  try {
    const { data: ev, error } = await untyped(db)
      .from('events')
      .select('visibility, scope_type, scope_id, host_id')
      .eq('id', eventId)
      .maybeSingle()
    if (error || !ev) return false
    const row = ev as { visibility?: string | null; scope_type?: string | null; scope_id?: string | null; host_id?: string | null }
    if (row.visibility !== 'circle_only' || row.scope_type !== 'circle' || !row.scope_id) return true
    if (row.host_id === profileId) return true
    const [membership, circle, cohost] = await Promise.all([
      untyped(db).from('memberships').select('id').eq('circle_id', row.scope_id).eq('profile_id', profileId).eq('status', 'active').maybeSingle(),
      untyped(db).from('circles').select('id').eq('id', row.scope_id).eq('host_id', profileId).maybeSingle(),
      untyped(db).from('event_cohosts').select('id').eq('event_id', eventId).eq('profile_id', profileId).eq('status', 'accepted').maybeSingle(),
    ])
    return !!(membership?.data || circle?.data || cohost?.data)
  } catch {
    return false
  }
}

type RemoveOutcome = 'removed' | 'already_removed' | 'not_member' | 'is_host' | 'no_circle'

/** remove_circle_member: atomic and safe to repeat. Throws only when the call itself failed. */
export async function removeCircleMemberRow(
  db: Db,
  circleId: string,
  profileId: string,
  removedBy: string,
): Promise<{ outcome: RemoveOutcome; freedEventIds: string[] }> {
  const { data, error } = await untyped(db).rpc('remove_circle_member', {
    p_circle_id: circleId,
    p_profile_id: profileId,
    p_removed_by: removedBy,
  })
  if (error) throw new Error(error.message ?? 'remove_circle_member failed')
  const out = (data ?? {}) as { outcome?: RemoveOutcome; freed_event_ids?: string[] | null }
  if (!out.outcome) throw new Error('remove_circle_member returned no outcome')
  return { outcome: out.outcome, freedEventIds: out.freed_event_ids ?? [] }
}

/** readmit_circle_member: forget the removal. Adds nobody. */
export async function readmitCircleMemberRow(db: Db, circleId: string, profileId: string): Promise<void> {
  const { error } = await untyped(db).rpc('readmit_circle_member', { p_circle_id: circleId, p_profile_id: profileId })
  if (error) throw new Error(error.message ?? 'readmit_circle_member failed')
}

export interface RemovedPerson {
  profileId: string
  name: string
  handle: string | null
  removedAt: string
}

/** Who this Circle removed, newest first. [] on any error, including a missing table. */
export async function listCircleRemovals(db: Db, circleId: string): Promise<RemovedPerson[]> {
  try {
    const { data, error } = await untyped(db)
      .from('circle_removals')
      .select('profile_id, removed_at, profile:profiles!profile_id ( display_name, handle )')
      .eq('circle_id', circleId)
      .order('removed_at', { ascending: false })
      .limit(100)
    if (error || !Array.isArray(data)) return []
    return (data as Array<{ profile_id: string; removed_at: string; profile: { display_name: string | null; handle: string | null } | null }>).map((r) => ({
      profileId: r.profile_id,
      name: r.profile?.display_name?.trim() || r.profile?.handle || 'Former member',
      handle: r.profile?.handle ?? null,
      removedAt: r.removed_at,
    }))
  } catch {
    return []
  }
}
