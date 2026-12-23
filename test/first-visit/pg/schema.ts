import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Bridge } from './bridge'

/** The repo's own migrations, loaded unchanged and in file order on top of base.sql. */
export const MIGRATIONS = [
  // Delivery and the ledger
  'notification_preferences', 'engagement_events', 'notification_queue', 'email_events',
  // QR codes, tickets, seats and Space membership
  'qr_codes_dynamic_links', 'member_qr_codes', 'qr_scan_geo', 'qr_action_destinations', 'qr_scan_medium',
  'qr_source_passthrough', 'entry_point_ab', 'event_tickets', 'events_p0_capacity_visibility', 'event_ticket_types',
  'events_security_hardening', 'qr_codes_owner_purpose_full_unique', 'event_posts_media_cohosts', 'stewardships',
  'event_rsvp_depth', 'space_members', 'qr_space_id_splash', 'challenge_streak_atomic', 'event_cohost_invites',
  'event_posts_kind', 'event_lifecycle_audit_trail', 'event_ticket_membership_access', 'event_hide_address',
  // Guest seats, and the rules that guard them
  'signup_leads', 'guest_rsvp_seats', 'guest_rsvp_functions', 'award_zaps_atomic', 'guest_rsvp_zone_aware_gate',
  'capacity_trigger_seats_approval_not_requests', 'guest_rsvp_honours_the_booking_window',
  'event_capacity_trigger_locks_the_event_row', 'guest_rsvp_rpc_checks_status_and_owner',
  'signup_lead_updates_need_a_claim_token', 'outbox_dedupe_key_and_run_markers', 'award_gems_caps_on_the_callers_day',
  'entitlement_grants', 'event_rsvp_leads', 'guest_ticket_checkout', 'guest_seat_token', 'host_attested_attendance',
  'a_paid_ticket_is_a_seat_in_the_room', 'event_rsvps_member_write_guard', 'event_rsvps_approval_gated_insert',
  'space_loyalty', 'loyalty_regulars_layer', 'guest_rsvp_database_side_cap', 'signup_lead_first_holder_keeps_the_row',
  'event_rsvps_ticket_seat_guard',
  'space_bookings_no_overlap', 'booking_attendance', 'claim_outbox_jobs', 'booking_refund_outbox', 'booking_vacancy_alerts', 'booking_visit_reversal',
] as const

/** Path B's proposed migrations for the first visit, in file order. Loaded only when the file is
 *  here, so a checkout without one still runs and reports what the app then misses. The Circles and
 *  Spotlight proposals are off this path and need tables base.sql leaves out; all six are loaded
 *  together in test/local-db/path_b_migrations_together.py. */
const WHEN_PRESENT = [
  'qr_codes_create_within_cap', 'event_waitlist_order_and_reminder_reset', 'guest_rejoin_receipt_and_rsvp_feed',
  'door_admits_one_person_once',
]

/** Single statements from migrations too broad to load whole, run where the file would have run. */
const SHIMS: Record<string, string> = {
  // 20260714000000_space_email: the per-Space scope it gives the suppression list.
  email_events: 'alter table public.email_suppressions add column space_id uuid references public.spaces(id)',
  // 20260618000000_entity_partition_foundation_labs: a column it gives event_tickets.
  event_tickets: 'alter table public.event_tickets add column entity_id uuid',
  // 20270104000000_db_best_practice_lockdowns_and_fk_indexes, line 49: the old overload goes.
  entry_point_ab: 'drop function if exists public.record_qr_scan(uuid, uuid, text, text, double precision, double precision, text)',
}

export async function loadSchema(db: Bridge): Promise<void> {
  const root = process.cwd()
  await db.sql(readFileSync(path.join(root, 'test/first-visit/pg/base.sql'), 'utf8'))
  const folder = path.join(root, 'supabase/migrations')
  const present = existsSync(folder) ? readdirSync(folder) : []
  for (const suffix of [...MIGRATIONS, ...WHEN_PRESENT.filter((s) => present.some((f) => f.endsWith(`_${s}.sql`)))]) {
    await db.migration(suffix).catch((e: Error) => {
      throw new Error(`migration ${suffix} did not load: ${e.message}`)
    })
    if (SHIMS[suffix]) await db.sql(SHIMS[suffix])
  }
}
