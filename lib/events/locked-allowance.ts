// EVENT ALLOWANCES, COUNTED AND WRITTEN UNDER ONE LOCK. Server-only.
//
// createEvent and the RSVP actions ask the allowance seam "may one more be added?" in one request and
// write in the next (memberEventAllowanceOk, checkSpaceEventMeter, checkEventGuestMeter). Two requests
// for the last place both read the same count. The functions in
// supabase/migrations/20270402020200_events_locked_allowance.sql count and write in one transaction.
// This file is the app's side of them.
//
// THREE RULES, the allowance seam's own:
//   - Gates not live, an unlimited plan, a waived Space or any failed read gives a limit of null, and
//     a null limit never calls the database function: the write takes today's path, unchanged.
//   - The numbers are not here. They are read from lib/pricing (spaceAllowanceVerdict, allowanceAt).
//   - When the function is not installed the caller is told `unavailable` and uses today's write.
//
// The checks in lib/spaces/counted-meters.ts still run first and still word the refusal. They belong
// to the pricing owner and are not changed. This is the second, locked look at the moment of writing.

import 'server-only'
import { createHash } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { featureGatesLive } from '@/lib/pricing/settings'
import { allowanceAt } from '@/lib/pricing/feature-meters'
import { spaceAllowanceVerdict } from '@/lib/pricing/space-allowance'
import { resolveHostingSpaceIdFromRow } from '@/lib/events/host-space'

type RpcError = { code?: string; message?: string } | null
type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: RpcError }>
}

/** PostgREST (PGRST202) or Postgres (42883) saying the function is not there. */
function functionMissing(error: RpcError): boolean {
  if (!error) return false
  return error.code === 'PGRST202' || error.code === '42883'
}

async function gatesLive(): Promise<boolean> {
  try {
    return await featureGatesLive()
  } catch {
    return false // a flag read that fails never turns a limit on
  }
}

/** The published number for a Space meter, or null when nothing is enforced for this Space. Asked with
 *  a usage of zero so the answer is the plan's own number: the count happens under the lock. */
async function spaceLimit(spaceId: string, key: string): Promise<number | null> {
  const verdict = await spaceAllowanceVerdict(spaceId, key, 0)
  return verdict.enforced && typeof verdict.allowance === 'number' ? verdict.allowance : null
}

async function memberLimit(profileId: string, key: string): Promise<number | null> {
  const { data } = await createAdminClient()
    .from('profiles')
    .select('membership_tier')
    .eq('id', profileId)
    .maybeSingle()
  const tier = (data as { membership_tier: string | null } | null)?.membership_tier ?? 'free'
  const allowance = allowanceAt(key, tier)
  return typeof allowance === 'number' ? allowance : null
}

/** How many upcoming events this host may hold: the Space's `space_events` number when a Space hosts,
 *  else the member's own `event_create` number. Null means no limit applies. Fails to null. */
export async function eventCreateLimit(input: {
  hostProfileId: string
  hostSpaceId: string | null
}): Promise<number | null> {
  try {
    if (!(await gatesLive())) return null
    return input.hostSpaceId
      ? await spaceLimit(input.hostSpaceId, 'space_events')
      : await memberLimit(input.hostProfileId, 'event_create')
  } catch {
    return null
  }
}

/** How many people may be going to this event: the hosting Space's `space_event_guests` number, else
 *  the host's own `event_guests` number. Null means no limit applies. Fails to null. */
export async function eventGuestLimit(eventId: string): Promise<number | null> {
  try {
    if (!(await gatesLive())) return null
    const { data } = await createAdminClient()
      .from('events')
      .select('space_id, host_space_id, host_id')
      .eq('id', eventId)
      .maybeSingle()
    if (!data) return null
    const row = data as { space_id: string | null; host_space_id: string | null; host_id: string | null }
    const hostingSpaceId = await resolveHostingSpaceIdFromRow(row)
    if (hostingSpaceId) return await spaceLimit(hostingSpaceId, 'space_event_guests')
    return row.host_id ? await memberLimit(row.host_id, 'event_guests') : null
  } catch {
    return null
  }
}

/**
 * A request key the browser sent with the form, tied to the member who sent it AND to what they
 * asked for, so the same open form used for a different event is a different request. Anything that
 * does not look like a key is dropped, and the create has no replay protection, as today.
 */
export function eventCreateRequestKey(raw: unknown, hostProfileId: string, asked: readonly unknown[]): string | null {
  if (typeof raw !== 'string') return null
  const key = raw.trim()
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(key)) return null
  const what = createHash('sha256').update(JSON.stringify(asked)).digest('hex').slice(0, 24)
  return `event:${hostProfileId}:${key}:${what}`
}

type LockedCreateResult =
  | { status: 'created' | 'replayed'; id: string }
  | { status: 'over_allowance' }
  | { status: 'unavailable' }
  | { status: 'failed'; error: RpcError }

/**
 * Insert one event under the lock for its meter. `row` is the exact payload the plain insert would
 * send, so `host_id` and `host_space_id` in it must match the two ids given here (the function
 * refuses a row that sits on a different meter).
 */
export async function createEventWithinAllowance(input: {
  hostProfileId: string
  hostSpaceId: string | null
  limit: number
  requestKey: string | null
  row: Record<string, unknown>
}): Promise<LockedCreateResult> {
  try {
    const admin = createAdminClient() as unknown as RpcClient
    const { data, error } = await admin.rpc('events_create_within_allowance', {
      _host: input.hostProfileId,
      _space: input.hostSpaceId,
      _limit: input.limit,
      _request_key: input.requestKey,
      _events: [input.row],
    })
    if (functionMissing(error)) return { status: 'unavailable' }
    if (error) return { status: 'failed', error }
    const result = (data ?? {}) as { status?: string; ids?: string[] }
    if (result.status === 'over_allowance') return { status: 'over_allowance' }
    const id = result.ids?.[0]
    if ((result.status === 'created' || result.status === 'replayed') && typeof id === 'string') {
      return { status: result.status, id }
    }
    // 'key_taken' or a shape this code does not know: a refusal, never a second unlocked write.
    return { status: 'failed', error: { message: `events_create_within_allowance: ${result.status ?? 'no status'}` } }
  } catch (e) {
    return { status: 'failed', error: { message: e instanceof Error ? e.message : String(e) } }
  }
}

type LockedYesResult =
  | { status: 'going' | 'waitlist' }
  | { status: 'unavailable' }
  | { status: 'failed'; error: RpcError }

/**
 * The member says yes on their OWN session, so row security and every seat guard still decide. The
 * database stores going, or waitlist once `limit` people are going. `session` is the member's client.
 */
export async function sayYesWithinGuestAllowance(
  session: unknown,
  input: { eventId: string; limit: number; pending: boolean },
): Promise<LockedYesResult> {
  try {
    const { data, error } = await (session as RpcClient).rpc('event_rsvp_within_guest_allowance', {
      _event: input.eventId,
      _limit: input.limit,
      _pending: input.pending,
    })
    if (functionMissing(error)) return { status: 'unavailable' }
    if (error) return { status: 'failed', error }
    const status = (data as { status?: string } | null)?.status
    if (status === 'going' || status === 'waitlist') return { status }
    return { status: 'failed', error: { message: 'event_rsvp_within_guest_allowance returned no seat' } }
  } catch (e) {
    return { status: 'failed', error: { message: e instanceof Error ? e.message : String(e) } }
  }
}
