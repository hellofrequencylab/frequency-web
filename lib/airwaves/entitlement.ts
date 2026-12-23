import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Price } from '@/lib/commerce/types'

// authz-delegated: this file writes nothing. Its one service-role call is the read-only
// airwaves_listener_grant decision, asked for the signed-in listener that lib/airwaves/playback.ts
// resolved on the server. A listener id never comes from the browser.
// THE ENTITLEMENT BOUNDARY for a paid or entitled Recording.
//
// Purchases, refunds, subscriptions and expiry belong to commerce (Path A). Airwaves asks ONE
// question here, on every playback request, and never stores the answer: may this profile play this
// Recording right now, and until when? A refund, a lapsed term or a revoked grant must read as
// `allowed: false` on the next request.
//
interface RecordingAccessRequest {
  recordingId: string
  spaceId: string
  price: Price
  requiredEntitlement: string | null
  /** The signed-in listener. An anonymous request never reaches this boundary. */
  viewerProfileId: string
}

interface RecordingAccessDecision {
  privatePath?: string
  allowed: boolean
  /** When the access ends, ISO 8601, or null for no end date. A past or unreadable value is a refusal. */
  expiresAt: string | null
}

export async function recordingAccessDecision(request: RecordingAccessRequest): Promise<RecordingAccessDecision> {
  const denied = { allowed:false, expiresAt:null }
  if (!request.viewerProfileId || !request.spaceId || !request.recordingId ||
    (request.price.mode==='free' && !request.requiredEntitlement)) return denied
  try {
    const client: SupabaseClient = createAdminClient()
    const {data,error} = await client.rpc('airwaves_listener_grant',{
      _recording: request.recordingId, _space: request.spaceId, _listener: request.viewerProfileId,
    })
    if (error || data?.allowed !== true || !(data.expiresAt === null || typeof data.expiresAt === 'string')
      || !restrictedDeliveryVerified(data) || !accessInForce(data)) return denied
    return { allowed:true, expiresAt:data.expiresAt, privatePath:data.privatePath }
  } catch { return denied }
}

export function restrictedDeliveryVerified(decision?: RecordingAccessDecision): boolean {
  return decision?.allowed === true && typeof decision.privatePath === 'string' && !!decision.privatePath.trim()
}

/** Is a decision in force at `now`? PURE. Anything unreadable is a refusal. */
export function accessInForce(decision: RecordingAccessDecision | null | undefined, now: Date = new Date()): boolean {
  if (!decision || decision.allowed !== true) return false
  if (decision.expiresAt == null) return true
  const until = Date.parse(decision.expiresAt)
  return Number.isFinite(until) && until > now.getTime()
}
