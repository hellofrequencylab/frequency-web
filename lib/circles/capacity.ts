// Circle capacity: the count and the write in ONE database call, under one lock.
//
// Two meters count Circles. `space_circles` is a Space's Circles (draft, forming, active);
// `circle_host` is the live Circles one member hosts. Each used to be counted in one request and
// written in the next, so two people taking the last place both passed. The two functions of
// supabase/migrations/20270402040300_circles_within_cap.sql count and write under an advisory lock
// scoped to the Space (or the Host) and the meter. Proven with real concurrent clients in
// test/local-db/circles_capacity.py.
//
// WHEN THE FUNCTIONS ARE NOT INSTALLED the answer is `not_installed` and the caller keeps its
// earlier count-then-write, so the app works before and after the migration is applied. Any other
// failure is `failed`: the caller stops, it does not fall back to an unlocked write.
//
// WHEN NO CAP APPLIES (the gates are not live, an unlimited plan, a waived Space) there is no last
// place to race for, so callers skip the locked call and write as before.
//
// The caller hands in the service-role client it already holds (lib/circles/remix.ts, draft.ts) and
// has already decided who may write. Both functions are service role only: a browser role calling
// them is refused by the grant (proven in the Postgres script). No client is created here.

import { log, briefError } from '@/lib/log'
import { spaceAllowanceVerdict } from '@/lib/pricing/space-allowance'
import { allowanceAt } from '@/lib/pricing/feature-meters'
import { featureGatesLive } from '@/lib/pricing/settings'
import { checkSpaceCircleMeter } from '@/lib/spaces/counted-meters'

// ── PATH A BOUNDARY: the cap as a number ─────────────────────────────────────────────────────────
// The plan rules belong to lib/pricing. The existing helpers answer yes or no for a count the app
// took earlier; a locked write needs the NUMBER, so the database can compare it with a count taken
// under the lock. These two read it through lib/pricing's own exports and change nothing there.
// Both FAIL-SAFE to null (no cap), the same direction as the helpers they sit beside.

/** A Space's published allowance of Circles, or null when none is being enforced. */
export async function spaceCircleCap(spaceId: string): Promise<number | null> {
  try {
    const verdict = await spaceAllowanceVerdict(spaceId, 'space_circles', 0)
    return verdict.enforced && typeof verdict.allowance === 'number' ? verdict.allowance : null
  } catch {
    return null
  }
}

/** How many live Circles a member on this tier may host, or null when none is being enforced. */
export async function circleHostCap(tier: string | null | undefined): Promise<number | null> {
  try {
    if (!(await featureGatesLive())) return null
    const allowance = allowanceAt('circle_host', tier ?? 'free')
    return typeof allowance === 'number' ? allowance : null
  } catch {
    return null
  }
}

// ── The locked writes ────────────────────────────────────────────────────────────────────────────

/** Thrown by a draft writer when the Space has every Circle its plan includes. */
export class CircleCapacityError extends Error {
  constructor() {
    super(SPACE_CIRCLES_FULL_MESSAGE)
    this.name = 'CircleCapacityError'
  }
}
/** Shown only when the Space's own meter sentence cannot be read back. */
export const SPACE_CIRCLES_FULL_MESSAGE =
  'This Space has every Circle its plan includes. Every Circle you have stays. See plans to add more.'

type RpcError = { code?: string; message?: string } | null
type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: RpcError }>

/** PostgREST (PGRST202) and Postgres (42883) both say "no such function" before it is applied. */
const notInstalled = (error: RpcError) => error?.code === 'PGRST202' || error?.code === '42883'

/** The service-role client, as far as this file uses it. */
interface CapacityDb {
  rpc: unknown
}

async function call(admin: CapacityDb, fn: string, args: Record<string, unknown>): Promise<{ status: string; id?: string; used?: number }> {
  try {
    // Not in the generated types until the migration is applied and they are regenerated.
    const rpc = (admin.rpc as (...a: unknown[]) => unknown).bind(admin) as unknown as Rpc
    const { data, error } = await rpc(fn, args)
    if (error) {
      if (notInstalled(error)) return { status: 'not_installed' }
      log.error('circles.capacity.failed', { fn, code: error.code, message: error.message })
      return { status: 'failed' }
    }
    const r = (data ?? {}) as { status?: unknown; id?: unknown; used?: unknown }
    return {
      status: typeof r.status === 'string' ? r.status : 'failed',
      id: typeof r.id === 'string' ? r.id : undefined,
      used: typeof r.used === 'number' ? r.used : undefined,
    }
  } catch (err) {
    log.error('circles.capacity.failed', { fn, message: briefError(err) })
    return { status: 'failed' }
  }
}

type CreateDraftResult =
  /** `replayed`: an earlier attempt of this same request already wrote it. */
  | { status: 'created' | 'replayed'; id: string }
  | { status: 'over_cap'; used: number }
  | { status: 'slug_taken' | 'not_installed' | 'failed' }

/** The columns a draft Circle starts with. The database sets status, host, Space and member count itself. */
interface DraftCircleRow {
  name: string
  slug: string
  about?: string | null
  type?: string
  member_cap?: number
  primary_pillar?: string | null
  origin_template_id?: string | null
}

/** Create one draft Circle in a Space, counted against `cap` under the Space's lock. */
export async function createCircleDraftWithinCap(admin: CapacityDb, input: {
  spaceId: string
  hostId: string
  cap: number
  circle: DraftCircleRow
  /** The same key on a retry returns the first Circle. 8 to 200 characters. */
  requestKey?: string | null
}): Promise<CreateDraftResult> {
  const key = input.requestKey?.trim()
  const r = await call(admin, 'circle_draft_create_within_cap', {
    _space: input.spaceId,
    _host: input.hostId,
    _cap: input.cap,
    _circle: input.circle,
    _request: key && key.length >= 8 && key.length <= 200 ? key : null,
  })
  if ((r.status === 'created' || r.status === 'replayed') && r.id) return { status: r.status, id: r.id }
  if (r.status === 'over_cap') return { status: 'over_cap', used: r.used ?? input.cap }
  if (r.status === 'slug_taken' || r.status === 'not_installed') return { status: r.status }
  return { status: 'failed' }
}

export type PublishResult = {
  /** `replayed`: the Circle was already live from an earlier attempt. */
  status: 'published' | 'replayed' | 'over_cap' | 'not_host' | 'not_found' | 'not_installed' | 'failed'
}

/** Set one draft live, counted against `cap` under the Host's lock. */
export async function publishCircleWithinCap(
  admin: CapacityDb,
  input: { circleId: string; hostId: string; cap: number },
): Promise<PublishResult> {
  const r = await call(admin, 'circle_publish_within_cap', { _circle: input.circleId, _host: input.hostId, _cap: input.cap })
  const known = ['published', 'replayed', 'over_cap', 'not_host', 'not_found', 'not_installed'] as const
  const status = known.find((s) => s === r.status)
  return { status: status ?? 'failed' }
}

/** The sentence a full Space is refused with: the meter's own, or the plain one when it cannot say. */
export async function spaceCirclesFullMessage(spaceId: string): Promise<string> {
  try {
    const meter = await checkSpaceCircleMeter(spaceId)
    return meter.ok ? SPACE_CIRCLES_FULL_MESSAGE : meter.error
  } catch {
    return SPACE_CIRCLES_FULL_MESSAGE
  }
}

type AttachResult = {
  /** `replayed`: the Circle is already in that Space. `moved`: it left the Space the caller read it in. */
  status: 'attached' | 'replayed' | 'over_cap' | 'moved' | 'not_found' | 'not_installed' | 'failed'
}

/**
 * Move one Circle into a Space, counted against `cap` under the SAME lock a create takes for that
 * Space (20270402040500), so a transfer and a create cannot both take the last place.
 */
export async function attachCircleWithinCap(
  admin: CapacityDb,
  input: { circleId: string; spaceId: string; fromSpaceId: string | null; cap: number },
): Promise<AttachResult> {
  const r = await call(admin, 'circle_attach_within_cap', {
    _circle: input.circleId, _space: input.spaceId, _from: input.fromSpaceId, _cap: input.cap,
  })
  const known = ['attached', 'replayed', 'over_cap', 'moved', 'not_found', 'not_installed'] as const
  return { status: known.find((s) => s === r.status) ?? 'failed' }
}
