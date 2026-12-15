// Server-side first-party tracking (ADR-070, ANALYTICS.md). `track()` is the only
// sanctioned way to record a product event into the engagement_events ledger — it
// validates against the taxonomy so coverage stays honest. Best-effort: analytics
// must never break a user action. It ALSO mirrors to GA4 server-side (Measurement
// Protocol, ADR-093) — the counterpart to the client's gtag mirror in trackClient —
// so events that never touch the browser (QR scans, referral attribution) still land.

// NOT `import 'server-only'` YET, and that is a finding rather than an omission.
//
// Adding it here is the right end state: this module reaches the database, and it was the
// payload at the end of the five-hop chain from <WebVitals /> in the root layout. That
// chain is broken now (sanitizeProps moved to ./sanitize).
//
// But turning the guard on fails the build, because it catches a SECOND, pre-existing
// leak on a completely different path:
//
//   lib/analytics/track.ts        [Client Component Browser]
//     <- lib/practices.ts
//     <- lib/journey-plans.ts
//     <- components/journey/v2/journey-settings.tsx   ('use client')
//
// journey-settings needs exactly one thing from journey-plans -- `normalizeJourneyMeeting`,
// a pure function -- and journey-plans imports `adoptPracticesForJourney` from practices,
// which imports track(). So the same shape as the analytics leak: a client component
// dragging a database module in for the sake of one pure helper.
//
// Fixing that means extracting the meeting-normalisation helpers out of journey-plans, and
// it deserves its own change with its own verification rather than being smuggled in here.
// The guard goes on in that change, where it can be proven rather than asserted.

import { recordEngagementEvent } from '@/lib/engagement/events'
// sanitizeProps lives in ./sanitize (dependency-free) rather than here, so client code
// can reach it without dragging THIS module's database imports into the browser bundle.
// Imported for local use and re-exported, because callers already import it from track.
import { pixelAllowsEvent, pixelSafeProps, sanitizeProps } from './sanitize'
export { sanitizeProps } from './sanitize'
import { isTrackedEvent } from './events'
import { firstActionKey, isFirstActionEvent } from './funnel-steps'
import { gaServerEnabled, sendGa4Event } from './ga-server'
import { hasConsent } from '@/lib/consent/consent'

/** The browser's GA identity, read from the `_ga` cookies (lib/analytics/ga-client-id.ts). */
interface GaIdentity {
  clientId: string
  sessionId: string | null
}

const LEAD_SOURCES = new Set(['create_space', 'beta_induction', 'feature_funnel', 'event_rsvp', 'event_ticket'])

/** Record a product event into engagement_events. Unknown events are dropped (not an
 *  error). Each call is a distinct ledger row (analytics events aren't deduped). */
export async function track(
  event: string,
  props: Record<string, unknown> = {},
  actorProfileId: string | null = null,
  opts: {
    /**
     * A STABLE idempotency key, for the rare event that must land AT MOST ONCE per subject rather
     * than once per call. The default key carries `Date.now()` + a random suffix, which is right for
     * ordinary product events (each call is its own ledger row) and wrong for a lifecycle fact.
     *
     * `account.created` is the case this exists for. Profile rows are written by a DB trigger on
     * `auth.users`, so no app code path runs exactly once at account creation; the nearest honest
     * seam is the first successful auth callback, and "first" is enforced HERE rather than by
     * timing. `recordEngagementEvent` upserts on `idempotency_key` with `ignoreDuplicates`, so
     * passing `account.created:<profileId>` means every later sign-in re-attempts the same row and
     * the ledger drops it. Self-healing: no window to miss, nothing to reconcile.
     */
    idempotencyKey?: string
    /** Browser GA identity. Signup and durable-lead mirrors require this instead of a synthetic ID. */
    gaIdentity?: GaIdentity | null
    /** The client collector records only first-party data; its browser already owns Google delivery. */
    mirrorGa?: boolean
  } = {},
): Promise<boolean> {
  if (!isTrackedEvent(event)) return false
  // LIVE-3782: nothing that happens in a practice sandbox is counted. An event naming a sandbox Space is dropped
  // here, at the source, before the ledger or any mirror sees it.
  const spaceRef = props.spaceId ?? props.space_id
  if (typeof spaceRef === 'string' && spaceRef) {
    const { isSandboxSpace } = await import('@/lib/spaces/sandbox-guard')
    if (await isSandboxSpace(spaceRef)) return false
  }
  if (event === 'lead.captured' && (!opts.idempotencyKey?.startsWith('lead.captured:') || opts.idempotencyKey.length <= 'lead.captured:'.length)) return false
  const clean = sanitizeProps(props)
  const result = await recordEngagementEvent({
    idempotencyKey:
      opts.idempotencyKey ??
      `track:${event}:${actorProfileId ?? 'anon'}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
    source: 'web',
    eventType: event,
    actorProfileId,
    context: clean,
  }).catch(() => null)
  const recorded = result?.recorded ?? false
  // THE FIRST USEFUL ACTION (EMAIL-089). One seam for every door: a member's first Circle, RSVP, practice or
  // finished quick build is the funnel's fourth step. The stable key makes the ledger keep the first and drop
  // every later one, so this is one cheap write on a handful of rare events and never a second count.
  if (isFirstActionEvent(event, actorProfileId)) {
    await recordEngagementEvent({
      idempotencyKey: firstActionKey(actorProfileId),
      source: 'web',
      eventType: 'funnel.first_action',
      actorProfileId,
      context: { kind: event },
    }).catch(() => null)
  }
  // Mirror to GA4 server-side (parity with the client gtag mirror). Fire-and-forget,
  // and gated on the actor's analytics consent (ADR-069): a member who opted out of
  // analytics doesn't have their account-tied usage sent to Google. Anonymous events
  // carry no account, so they pass through. Guest-purchase consent is OWN-061.
  //
  // LIVE-348: `ga_client_id` is the Measurement Protocol client_id, not an event
  // parameter. Lift it off the prop bag before the mirror so a purchase joins the
  // browser session that started checkout.
  const { ga_client_id, ga_session_id, ...gaParams } = clean
  // A STABLE-key event is a lifecycle fact that happens once (account.created). The ledger already
  // drops the repeat; the GA4 mirror must too, or every later sign-in re-sends it and a conversion
  // counts once per login instead of once per person.
  if (opts.idempotencyKey && !recorded) return false
  // A first-party-only event (the editor's Vera telemetry) is never mirrored, whoever calls and whatever they pass.
  if (opts.mirrorGa === false || !pixelAllowsEvent(event)) return recorded
  if (event === 'lead.captured') {
    const identity = opts.gaIdentity
    const source = gaParams.source
    if (gaServerEnabled() && identity && /^\d+\.\d+$/.test(identity.clientId) &&
      (identity.sessionId === null || /^\d{8,}$/.test(identity.sessionId)) &&
      typeof source === 'string' && LEAD_SOURCES.has(source)) {
      // Load request/account policy only for this server-authoritative conversion. The
      // first-party fact survives a declined browser, staff exclusion or unavailable evidence.
      try {
        const { requestGoogleAllowed } = await import('./server-google-policy')
        if (await requestGoogleAllowed()) {
          void mirrorToGa('generate_lead', { lead_source: source }, null, identity.clientId, identity.sessionId)
        }
      } catch { /* Analytics must not fail an accepted lead capture. */ }
    }
    return recorded
  }
  if (event === 'account.created') {
    // Google Ads imports the GA4 key event `sign_up`. It is sent only with the visitor's own `_ga`
    // identity (so it joins the session that carried the ad click, and a visitor who never loaded
    // the tag is never counted).
    if (opts.gaIdentity && await (await import('./server-google-policy')).requestGoogleAllowed()) {
      void mirrorToGa('sign_up', { method: String(gaParams.source ?? 'unknown') }, actorProfileId, opts.gaIdentity.clientId, opts.gaIdentity.sessionId)
    }
    return recorded
  }
  // ANALYTICS-CLEANUP (12-09): a caller that read the visitor's own `_ga` cookies (an RSVP, a walkthrough
  // booking, an event claim) joins that browser session, so the key event keeps its ad / search source.
  // Without this the mirror minted a random client id and every RSVP landed as a sourceless new user.
  const browser = opts.gaIdentity && /^\d+\.\d+$/.test(opts.gaIdentity.clientId) &&
    (opts.gaIdentity.sessionId === null || /^\d{8,}$/.test(opts.gaIdentity.sessionId)) ? opts.gaIdentity : null
  void mirrorToGa(
    event,
    gaParams,
    actorProfileId,
    typeof ga_client_id === 'string' ? ga_client_id : browser?.clientId ?? null,
    // Only validated checkout browser metadata can join a purchase to its original session.
    event === 'commerce.purchase' && typeof ga_client_id === 'string' && /^\d+\.\d+$/.test(ga_client_id) &&
      typeof ga_session_id === 'string' && /^\d{8,}$/.test(ga_session_id) ? ga_session_id
      : typeof ga_client_id !== 'string' ? browser?.sessionId ?? null : null,
  )
  return recorded
}

async function mirrorToGa(
  event: string,
  props: Record<string, string | number | boolean>,
  actorProfileId: string | null,
  clientId: string | null,
  sessionId: string | null = null,
): Promise<void> {
  if (!gaServerEnabled()) return
  // HYG-261: an anonymous event with no browser `_ga` identity has nobody to attach to. sendGa4Event would
  // mint a random client id, so every such event became a brand-new, sourceless GA4 "user" (1,534 phantom
  // users from qr_scanned alone, Dec 1-9 2026, against 276 real active users). The first-party ledger
  // above already counted it; Google gets only events that belong to a person or a browser.
  if (!actorProfileId && !clientId) return
  if (actorProfileId && !(await hasConsent(actorProfileId, 'analytics'))) return
  // LIVE-810: the ledger keeps the full bag; Google gets the pixel-safe one (no persona,
  // archetype, topic or Journey/Circle slug). Anonymous events skip the consent read above,
  // which is exactly why the strip happens here for every caller rather than per call site.
  await sendGa4Event(event, pixelSafeProps(props), actorProfileId, { clientId, sessionId })
}
