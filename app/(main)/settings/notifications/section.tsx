import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { isSmsProvisioned, isSmsConsentTableReady } from '@/lib/comms/sms'
import {
  DEFAULT_SETTINGS,
  type NotificationSettings,
} from '@/lib/notification-preferences'
import { hasConsent } from '@/lib/consent/consent'
import { NotificationsForm } from './form'
import { PushSettingsCard } from '@/components/push/permission-card'
import { SmsForm, type SmsFormState } from './sms-form'
import { QuietHoursForm } from './quiet-form'
import { SubjectMutesForm } from './mutes-form'
import { listMuteSubjects } from './mute-subjects'
import { VeraMemoryPanel } from '@/components/settings/vera-memory-panel'
import { ConsentScopesForm, type ConsentScopeState } from '@/components/settings/consent-scopes-form'
import type { SmsPreferences } from './sms-actions'

// The Notifications SECTION of the unified Settings page (DAWN 2 screen pass). This is
// the server half that used to be app/(main)/settings/notifications/page.tsx, unchanged
// in behavior: the channels × topics grid (NotificationsForm), the SMS opt-in card
// (SmsForm). The consent scopes (ConsentScopesForm) are privacy choices, so they render on the
// Privacy tab through ConsentSection below (SCAN-1441). The old /settings/notifications route
// redirects here.
//
// The sms_* columns + sms_consent are not in the generated DB types yet (migration
// 20260626010000, unapplied) — read them through loose row shapes (ADR-246). Defaults
// match the legal-safe defaults in lib/notification-preferences (all OFF, 8am-9pm).
const SMS_PREF_DEFAULTS: SmsPreferences = {
  sms_enabled: false,
  sms_dispatches: false,
  sms_events: false,
  sms_quiet_start_hour: 8,
  sms_quiet_end_hour: 21,
}

export async function NotificationsSection() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) notFound()

  // RLS covers all reads: profiles self-read + notification_preferences owner-read +
  // sms_consent select-own.
  const { data: profile } = await supabase
    .from('profiles')
    .select('id')
    .eq('auth_user_id', user.id)
    .maybeSingle()
  if (!profile) notFound()

  const { data: prefsRow } = await supabase
    .from('notification_preferences')
    .select('*')
    .eq('profile_id', profile.id)
    .maybeSingle()

  // Merge over defaults so a row written before the Phase 6 columns shipped (no
  // *_comments / freq_* keys) still resolves every field to its canonical default.
  const initial: NotificationSettings = prefsRow
    ? { ...DEFAULT_SETTINGS, ...(prefsRow as unknown as Partial<NotificationSettings>) }
    : DEFAULT_SETTINGS

  // SMS preferences live on the same notification_preferences row (typed columns).
  const smsPreferences: SmsPreferences = {
    sms_enabled: prefsRow?.sms_enabled ?? SMS_PREF_DEFAULTS.sms_enabled,
    sms_dispatches: prefsRow?.sms_dispatches ?? SMS_PREF_DEFAULTS.sms_dispatches,
    sms_events: prefsRow?.sms_events ?? SMS_PREF_DEFAULTS.sms_events,
    sms_quiet_start_hour: prefsRow?.sms_quiet_start_hour ?? SMS_PREF_DEFAULTS.sms_quiet_start_hour,
    sms_quiet_end_hour: prefsRow?.sms_quiet_end_hour ?? SMS_PREF_DEFAULTS.sms_quiet_end_hour,
  }

  // The sms_consent ledger may not exist yet (migration 20260626010000 is unapplied in
  // prod). Probe before reading it so a missing relation degrades to the "coming soon"
  // SMS state rather than surfacing a Postgres error. SMS is only offered when the A2P
  // env flags are set AND the ledger table is present.
  const smsTableReady = await isSmsConsentTableReady()

  // Latest sms_consent row (member reads own via RLS). opted_in => verified + consented.
  const consentRow = smsTableReady
    ? (
        await supabase
          .from('sms_consent')
          .select('status, phone')
          .eq('profile_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
      ).data
    : null

  // The Spaces + Circles this member belongs to, each carrying its current mute state
  // (lib/notification-preferences `listSubjectMutes` merged over the membership reads).
  // Fail-safe to [] inside the helper, which renders the card's empty state.
  const muteSubjects = await listMuteSubjects(profile.id)

  const optedIn = consentRow?.status === 'opted_in' && !!consentRow?.phone
  const smsInitial: SmsFormState = {
    optedIn,
    maskedPhone: optedIn && consentRow?.phone ? maskNumber(consentRow.phone) : null,
    preferences: smsPreferences,
  }

  return (
    <div>
      <NotificationsForm initial={initial} />
      {/* Push reaches a device only after the member turns it on HERE, with a tap (LIVE-701): a
          prompt with no gesture is refused on iPhone and quieted in Chrome. */}
      <PushSettingsCard />
      <QuietHoursForm initial={{ start: prefsRow?.quiet_hours_start ?? null, end: prefsRow?.quiet_hours_end ?? null }} />
      {/* SMS is server-gated two ways: the A2P env flags (isSmsProvisioned) AND the
          consent ledger actually existing (smsTableReady). Pass the combined boolean so
          the client form renders a "Coming soon" state until BOTH are true. */}
      <SmsForm initial={smsInitial} smsProvisioned={isSmsProvisioned() && smsTableReady} />
      {/* One Mute switch per Space/Circle the member belongs to. Scoped to that subject
          only: the grid above is untouched by anything this card writes. */}
      <SubjectMutesForm initial={muteSubjects} />
    </div>
  )
}

function maskNumber(e164: string): string {
  const last4 = e164.replace(/\D/g, '').slice(-4)
  return `••• ••• ${last4}`
}

/** Privacy and consent (marketing email, Vera's memory, product analytics): the Privacy tab's switches.
 *  The same form and server action the Notifications tab used to end with. */
export async function ConsentSection() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) notFound()
  const { data: profile } = await supabase.from('profiles').select('id').eq('auth_user_id', user.id).maybeSingle()
  if (!profile) notFound()

  // Current consent state for the member-controllable scopes. hasConsent falls back to
  // each scope's default when the member has never recorded a choice.
  const [marketing, aiMemory, analytics] = await Promise.all([
    hasConsent(profile.id, 'email_marketing'),
    hasConsent(profile.id, 'ai_memory'),
    hasConsent(profile.id, 'analytics'),
  ])
  const consentInitial: ConsentScopeState = {
    email_lifecycle: true, // governed by per-category unsubscribe, not shown as a toggle
    email_marketing: marketing,
    ai_memory: aiMemory,
    analytics: analytics,
  }

  return (
    <>
      <ConsentScopesForm initial={consentInitial} />
      <VeraMemoryPanel />
    </>
  )
}
