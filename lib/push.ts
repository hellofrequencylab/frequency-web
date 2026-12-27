// Web Push sender.
//
// Loads VAPID config from env. If keys aren't set, no-ops with a warning
// (matches the pattern used by lib/email.ts so the app never crashes from
// missing notification config).
//
// 410 Gone or 404 from the push service means the user revoked the
// subscription — we prune the row so the table stays small.

import * as webpush from 'web-push'
import { createAdminClient } from '@/lib/supabase/admin'
import { envString } from '@/lib/env/string'
import { resolveSendGate, type SendCategory } from '@/lib/comms/send-gate'
import type { PreferenceSubject } from '@/lib/notification-preferences'
import { nativePushEnabled, sendNativePush } from '@/lib/push-native'

const PUBLIC_KEY  = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
const PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY
const SUBJECT     = envString('VAPID_SUBJECT', 'mailto:hello@frequencylocal.com')

/** Is push SENDING armed in this deployment? Booleanized, never the key itself.
 *
 *  WHY THIS EXISTS, and why it is exported rather than inferred. `configure()` below is a
 *  fail-safe: with no keys it warns once and every send becomes a silent no-op. That is the
 *  exact shape AGENTS.md names — "every fail-safe needs a gate that notices it fired" — and
 *  here nothing did. Production carries 24 push subscriptions, 5 of them from the last 30 days:
 *  two dozen members granted permission, and whether a single notification can actually leave
 *  the process was unanswerable without dashboard access, because the ONLY signal was a
 *  `console.warn` in a runtime log.
 *
 *  So it is published as a boolean on /api/status, the same move LIVE-053 made for the Sentry
 *  DSN. `curl /api/status` now answers "can this deployment send a push?" in one line.
 *
 *  BOTH halves are required: the public key alone proves only that a browser could SUBSCRIBE
 *  (which push_subscriptions already proves), never that the server can SEND. */
export const pushSendingEnabled = Boolean(PUBLIC_KEY && PRIVATE_KEY)

let configured = false
function configure(): boolean {
  if (configured) return true
  if (!PUBLIC_KEY || !PRIVATE_KEY) {
    console.warn('[push] VAPID keys not set — push sending disabled.')
    return false
  }
  webpush.setVapidDetails(SUBJECT, PUBLIC_KEY, PRIVATE_KEY)
  configured = true
  return true
}

export type PushPayload = {
  title: string
  body:  string
  url:   string
  tag?:  string
  /** Buttons on the notification (web push only; public/sw.js handles them). EMAIL-142: Send / Review on an email
   *  waiting for the owner's OK. */
  actions?: { action: string; title: string }[]
  /** What a Send button answers (EMAIL-142): the service worker posts it to /api/spaces/approval. */
  answer?: { spaceId: string; enrollmentId: string }
}

// Fan out to all push subscriptions for a single profile. Runs the full
// send-gate (preferences + consent + suppression) before touching the DB —
// if the gate denies, returns 0 without loading subscriptions. Prunes
// revoked subscriptions in-place (404/410 from the push service).
export async function sendPushToProfile(
  profileId: string,
  payload:   PushPayload,
  category:  SendCategory,
  // The Space/Circle this push is about, when the caller has one in scope. Without it the gate
  // cannot honour "Mute a Circle or Space" (the per-subject mute is only consulted when a subject
  // is supplied — lib/comms/send-gate.ts), which is how that card wrote 21 rows nothing read.
  options: { subject?: PreferenceSubject } = {},
): Promise<number> {
  const webReady = configure()
  // Nothing can leave this process: skip the gate's reads entirely.
  if (!webReady && !nativePushEnabled) return 0

  // ONE gate for every transport (LIVE-720): preferences, consent, suppression and mutes decide
  // once, then web push and the native app transport (lib/push-native.ts) each deliver.
  const gate = await resolveSendGate(profileId, 'push', category, { subject: options.subject })
  if (!gate.allowed) return 0

  const native = await sendNativePush(profileId, payload)
  if (!webReady) return native
  return native + (await sendWebPush(profileId, payload))
}

/** The Web Push transport: every browser subscription the profile holds. Gate already passed. */
async function sendWebPush(profileId: string, payload: PushPayload): Promise<number> {
  const admin = createAdminClient()
  const { data: subs } = await admin
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('profile_id', profileId)

  type SubRow = { id: string; endpoint: string; p256dh: string; auth: string }
  const subsList = (subs ?? []) as SubRow[]
  if (!subsList.length) return 0

  const body = JSON.stringify(payload)
  let sent = 0

  for (const s of subsList) {
    try {
      await webpush.sendNotification(
        {
          endpoint: s.endpoint,
          keys:     { p256dh: s.p256dh, auth: s.auth },
        },
        body,
      )
      sent++
      // Touch last_used_at so we know the subscription is alive.
      await admin
        .from('push_subscriptions')
        .update({ last_used_at: new Date().toISOString() })
        .eq('id', s.id)
    } catch (err) {
      const status = (err as { statusCode?: number })?.statusCode
      if (status === 404 || status === 410) {
        // Subscription revoked or expired — prune it.
        await admin.from('push_subscriptions').delete().eq('id', s.id)
      } else {
        console.error('[push] sendNotification failed:', err)
      }
    }
  }

  return sent
}
