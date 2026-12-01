// The operator lifecycle send (LIVE-1141): a Space owner gets the day 1, 3 and 7 emails from lib/marketing/operator-emails.
// Runs inside the hourly lifecycle-triggers cron with that cron's own service-role client, so it adds no admin client of its
// own. Idempotent twice over: a send is only due in the day after its mark,
// and the outbox dedupes on the Space and the day. Every send passes the lifecycle send gate (preference, consent and
// suppression in one decision), and one owner's failure never stops the next.
import type { SupabaseClient } from '@supabase/supabase-js'
import { enqueueEmail, listUnsubscribeHeaders } from '@/lib/email'
import { buildUnsubscribeUrl } from '@/lib/unsubscribe-tokens'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { reserveLifecycleSend, releaseLifecycleSend } from '@/lib/lifecycle/cap-io'
import { buildOperatorEmail, operatorFocus, OPERATOR_DAYS, type OperatorDay } from '@/lib/marketing/operator-emails'
import { loadInventory } from '@/lib/launch/inventory-io'
import { nextBestStep, type NextBestStep } from '@/lib/launch/next-best-step'
import { log } from '@/lib/log'
import { hourInZone } from '@/lib/time/zone'
import { HOME_TZ } from '@/lib/time/home-zone'
import { readOperatorOffer } from '@/lib/offers/operator-offer'

const DAY_MS = 86_400_000
/** A send is due for the day after its mark. The cron runs hourly, so each Space's day window holds a stretch of its
 *  owner's daytime, and the outbox key stops a second send inside it. */
const GRACE_DAYS = 1

/** Owner-local hours an operator email may go out in: 8:00 to 19:59 (SCAN-1376). Before this the one daily run sent at
 *  00:00 UTC, which is late afternoon in Pacific and the middle of the night in most other places. */
const SEND_WINDOW = { startHour: 8, endHour: 20 } as const

/** True when `now` falls inside the send window in the Space's own zone (HOME_TZ when it has none). Pure. */
export function inSendWindow(now: Date, timeZone: string | null | undefined): boolean {
  const hour = hourInZone(now, timeZone || HOME_TZ)
  return hour >= SEND_WINDOW.startHour && hour < SEND_WINDOW.endHour
}

type OperatorSpaceRow = {
  id: string
  name: string | null
  slug: string | null
  type: string | null
  mode_variant: string | null
  preferences?: { profileData?: { kind?: string | null; category?: string | null } | null } | null
  owner_profile_id: string | null
  created_at: string
  time_zone?: string | null
  plan?: string | null
}

/** The live welcome clock's end in Pacific, or null when none is running. Pure. */
export function welcomeEndsLabelFor(meta: unknown, now: number): string | null {
  const offer = readOperatorOffer(meta, now)
  if (offer.status !== 'live') return null
  return new Date(offer.endsAtMs).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: HOME_TZ })
}

/** The one email due for a Space of this age, or null. Pure. */
export function operatorDayDue(ageDays: number): OperatorDay | null {
  for (const day of [...OPERATOR_DAYS].reverse()) {
    if (day === 0) continue // day 0 is sent when the Space is created, not by the daily run
    if (ageDays >= day && ageDays < day + GRACE_DAYS) return day
  }
  return null
}

type OperatorLifecycleResult = { sent: number; skipped: number; failed: number }

/** One email for one Space, through the send gate. 'skipped' when there is nowhere to send or the owner opted out;
 *  throws only on a real failure, so the caller can count it and move on. */
export async function sendOperatorEmailForSpace(
  admin: SupabaseClient,
  space: OperatorSpaceRow,
  day: OperatorDay,
): Promise<'sent' | 'skipped'> {
  if (!space.owner_profile_id || !space.slug) return 'skipped'
  const { data: profileData } = await admin
    .from('profiles')
    .select('display_name, auth_user_id, meta')
    .eq('id', space.owner_profile_id)
    .maybeSingle()
  const profile = profileData as { display_name: string | null; auth_user_id: string | null; meta?: unknown } | null
  if (!profile?.auth_user_id) return 'skipped'
  const { data: userData } = await admin.auth.admin.getUserById(profile.auth_user_id)
  const email = userData?.user?.email
  if (!email) return 'skipped'
  if (!(await resolveSendGate(space.owner_profile_id, 'email', 'lifecycle', { email })).allowed) return 'skipped'
  // Days 1, 3 and 7 name the one next step the owner has not done (lib/launch/next-best-step.ts). Nothing left means there
  // is nothing honest to say, so the day is skipped. The one-day window (GRACE_DAYS) is the only mark a day has, so a
  // skipped day is not retried on the next run. A failed read is not "nothing left": it falls back to the fixed copy for the focus.
  let next: NextBestStep | null = null
  if (day !== 0) {
    const inventory = await loadInventory(space.id, space.owner_profile_id, [], true, { client: admin, personal: false })
    if (inventory) {
      next = nextBestStep(inventory.sections)
      if (!next) return 'skipped'
    }
  }
  const pd = space.preferences?.profileData
  const kind = pd?.kind ?? pd?.category
  // A Network is a Space with member Spaces; only the later emails care, so the count is read just for them.
  const hasChapters = day === 0 ? false : ((await admin.from('spaces').select('id', { count: 'exact', head: true }).eq('parent_id', space.id)).count ?? 0) > 0
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'
  // EMAIL-063: this is lifecycle mail, so it carries the RFC 8058 one-click unsubscribe like every other lifecycle
  // sender. The footer's own link opens /settings/notifications, which needs a sign-in.
  const unsubscribeUrl = buildUnsubscribeUrl({ baseUrl, profileId: space.owner_profile_id, category: 'lifecycle' })
  const message = buildOperatorEmail({
    day,
    focus: operatorFocus(space.type, space.mode_variant, { kind: kind ?? null, hasChapters }),
    to: email,
    greetingName: profile.display_name,
    spaceName: space.name ?? 'your Space',
    spaceSlug: space.slug,
    next,
    baseUrl,
    welcomeEndsLabel: day === 0 || (space.plan ?? 'free') !== 'free' ? null : welcomeEndsLabelFor(profile.meta, Date.now()),
  })
  // The cross-email cap (EMAIL-064, EMAIL-047): one lifecycle email a day, three a week per person, reserved right before
  // the enqueue. Nothing is claimed here but the outbox key, so 'capped' or 'error' leaves the day due for a later run
  // inside its window; 'duplicate' means this Space's day already went out.
  const dedupeKey = `operator_lifecycle:${space.id}:${day}`
  const reservation = await reserveLifecycleSend(admin, { recipient: email, profileId: space.owner_profile_id, kind: 'operator_lifecycle', dedupeKey })
  if (reservation !== 'reserved') {
    if (reservation !== 'duplicate') log.info('operator_lifecycle.held', { space_id: space.id, day, reservation })
    return 'skipped'
  }
  try {
    await enqueueEmail({ ...message, headers: listUnsubscribeHeaders(unsubscribeUrl) }, { dedupeKey })
  } catch (e) {
    // EMAIL-061: give the reservation back so the cap is not spent on an email that never left.
    await releaseLifecycleSend(admin, dedupeKey)
    throw e
  }
  return 'sent'
}

export async function sendOperatorLifecycle(
  admin: SupabaseClient,
  opts: { limit: number; now?: Date },
): Promise<OperatorLifecycleResult> {
  const now = opts.now ?? new Date()
  const since = new Date(now.getTime() - (Math.max(...OPERATOR_DAYS) + GRACE_DAYS) * DAY_MS).toISOString()
  const result: OperatorLifecycleResult = { sent: 0, skipped: 0, failed: 0 }
  const { data, error } = await admin
    .from('spaces')
    .select('id, name, slug, type, mode_variant, preferences, owner_profile_id, created_at, time_zone, plan')
    .eq('status', 'active')
    .neq('type', 'root')
    .gte('created_at', since)
    .order('created_at', { ascending: true })
    .limit(opts.limit)
  if (error) {
    log.error('cron.operator_lifecycle.fetch_failed', { error: error.message })
    result.failed++
    return result
  }
  for (const space of (data ?? []) as OperatorSpaceRow[]) {
    const day = operatorDayDue((now.getTime() - new Date(space.created_at).getTime()) / DAY_MS)
    // Outside the owner's daytime the Space waits for a later hour of the same day window.
    if (!day || !inSendWindow(now, space.time_zone)) {
      result.skipped++
      continue
    }
    try {
      result[await sendOperatorEmailForSpace(admin, space, day)]++
    } catch (e) {
      result.failed++
      log.error('cron.operator_lifecycle.send_failed', { space_id: space.id, error: e instanceof Error ? e.message : String(e) })
    }
  }
  return result
}
