/**
 * Which placements of one edition are closed right now, as a list (the IO half of lib/hunts/closures.ts).
 *
 * The claim doors and the finish read a Trail's published graph without closures, because that graph
 * is the one the validator passes. They also need to know which stops have left, so a stop behind a
 * withdrawn venue does not lock the stops after it and the finish rests on the stops that are left
 * (owner decision, 21 December 2026). This is that second read. `markClosed` (closures.ts) lays it over
 * the published graph for the evaluator.
 *
 * Null when any read failed or came back cut short. A caller then evaluates the published rule alone,
 * which is the behaviour before the decision: nothing is skipped on a guess.
 *
 * WHY THE SERVICE-ROLE CLIENT (check:admin-client). hunt_mission_placements, hunt_placements and
 * hunt_partners are service role only, with no policy for any member, like every FH-005 hunt table
 * (see lib/hunts/team-store.ts and edition-store.ts in the baseline), so no session read exists.
 * This file takes no actor and decides nothing about one: it returns placement ids of an edition the
 * caller already loaded, never a partner row, a venue name or a person, and it writes nothing. Each
 * caller (the claim doors in claim-store.ts and run-store.ts, the finish in run-finish.ts) derives
 * the profile on the server and checks it before asking. Refusal for the wrong actor is proven where
 * the actor is checked: lib/hunts/venue-facts.test.ts, venue-standing.test.ts and
 * claim-withdrawn.test.ts, and as database roles in test/local-db/hunts_space_suspension_claim.py
 * (anon and authenticated are refused with 42501).
 */
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import type { PartnerRow } from './authz'
import { closedPlacements, closedVenues, inactiveSpaces } from './closures'

// eslint-disable-next-line no-restricted-syntax -- the FH-005 hunt tables are not in the generated types yet (ADR-246 exception)
const db = () => createAdminClient() as unknown as SupabaseClient

const whole = (r: { data: unknown; count: number | null; error: unknown }): r is { data: Record<string, unknown>[]; count: number; error: null } =>
  !r.error && Array.isArray(r.data) && r.count === r.data.length && r.data.every((row: unknown) => row !== null && typeof row === 'object')

const STATUSES: readonly string[] = ['invited', 'accepted', 'declined', 'expired', 'withdrawn', 'suspended']

/**
 * The Spaces among `venueIds` that are not active right now. Empty without a read when no venue is
 * named. Null when the read failed or a row is not a Space row: the caller then reads nothing at all,
 * so no stop is closed, and none counted out, on a guess.
 */
export async function readInactiveSpaces(client: SupabaseClient, venueIds: readonly (string | null | undefined)[]): Promise<Set<string> | null> {
  const ids = [...new Set(venueIds.filter((id): id is string => typeof id === 'string' && id !== ''))].sort()
  if (ids.length === 0) return new Set()
  const { data, error } = await client.from('spaces').select('id, status').in('id', ids)
  if (error || !Array.isArray(data)) return null
  const rows = data as unknown[]
  if (rows.some((s) => s === null || typeof s !== 'object' || typeof (s as { id?: unknown }).id !== 'string' || typeof (s as { status?: unknown }).status !== 'string')) return null
  return inactiveSpaces(rows as { id: string; status: string }[])
}

async function readClosed(huntId: string, versionId: string, nowIso: string, withSpaces: boolean): Promise<string[] | null> {
  const client = db()
  const [bound, placed, partnered] = await Promise.all([
    client.from('hunt_mission_placements').select('placement_id, venue_space_id', { count: 'exact' }).eq('version_id', versionId).eq('hunt_id', huntId),
    client.from('hunt_placements').select('id, revoked_at', { count: 'exact' }).eq('hunt_id', huntId),
    client.from('hunt_partners').select('space_id, status, effective_at, revoked_at', { count: 'exact' }).eq('hunt_id', huntId),
  ])
  if (!whole(bound) || !whole(placed) || !whole(partnered)) return null
  const text = (v: unknown): v is string => typeof v === 'string' && v !== ''
  const stamp = (v: unknown): v is string | null => v === null || typeof v === 'string'
  if (bound.data.some((b) => !text(b.placement_id) || !(b.venue_space_id === null || b.venue_space_id === undefined || text(b.venue_space_id)))
    || placed.data.some((p) => !text(p.id))
    || partnered.data.some((p) => !text(p.space_id) || !STATUSES.includes(p.status as string) || !stamp(p.effective_at ?? null) || !stamp(p.revoked_at ?? null))) return null
  const bindings = bound.data.map((b) => ({ placement_id: b.placement_id as string, venue_space_id: (b.venue_space_id as string | null | undefined) ?? null }))
  const revoked = new Set(placed.data.filter((p) => p.revoked_at !== null && p.revoked_at !== undefined).map((p) => p.id as string))
  const partners = partnered.data.map((p) => ({
    spaceId: p.space_id as string,
    status: p.status as PartnerRow['status'],
    effectiveAt: (p.effective_at as string | null | undefined) ?? null,
    revokedAt: (p.revoked_at as string | null | undefined) ?? null,
  }))
  const inactive = withSpaces ? await readInactiveSpaces(client, bindings.map((b) => b.venue_space_id)) : new Set<string>()
  if (!inactive) return null
  return [...closedPlacements(bindings, revoked, closedVenues(partners, nowIso, inactive))].sort()
}

/**
 * The closed placement ids of one edition at `nowIso`, sorted: a pulled code, a venue whose partner row
 * is not in force, or a venue whose Space is not active. Null when it cannot be read whole.
 */
export async function loadClosedPlacements(huntId: string, versionId: string, nowIso: string = new Date().toISOString()): Promise<string[] | null> {
  return readClosed(huntId, versionId, nowIso, true)
}

/**
 * The same list by the rule before 20270402120100: Space status is not read. Only lib/hunts/run-finish.ts
 * asks, and only when hunt_run_finish answers by that older rule (the migration is not installed).
 */
export async function loadClosedPlacementsBeforeSpaces(huntId: string, versionId: string, nowIso: string = new Date().toISOString()): Promise<string[] | null> {
  return readClosed(huntId, versionId, nowIso, false)
}
