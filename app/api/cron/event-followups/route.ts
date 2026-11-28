// The post-gathering follow-up cron (LIVE-802, LIVE-803, ADR-1720). Hourly via Vercel Cron.
// Budget: 200 events per run, and the clock is CRON_TIME_BUDGET_MS from lib/cron/budget.ts.
//
// THE INVITE LOOP, FIRST HALF. A guest who RSVPd or bought a ticket without an account is the
// launch's warmest lead: they showed up for something real. Nothing followed up with them,
// because signup recovery excludes event_rsvp leads (lib/crm/lead-sources.ts). This cron emails
// each guest once, the day after the gathering, with one button that turns the seat into a
// Member account.
//
// THE CHECK-IN (LIVE-803). The same note asks everyone who said yes, members and guests,
// "Did you make it?". Yes records a self-reported attendance (app/api/events/made-it), and the
// note carries the group's next date with a bring-a-friend link. Members are gated by their
// events-category preference and suppression through the one send gate (ADR-169).
//
// THE WINDOW. An event is due when its end (ends_at, else starts_at plus two hours) fell between
// 2 and 26 hours ago, read through the event's own zone (eventInstant). Hourly runs re-enter the
// window about a day's worth of times; the queue's dedupe key, one per address per event, keeps
// it to one send. Cancelled events and pending approvals are never read.
//
// THE REPLAY PASS (owner 2026-11-18, Journeys rework). When a host sets a replay link on an event
// (events.details.replayUrl, the settings rail's "Replay link"), everyone who saved a seat gets it once,
// whether or not they came: a missed session is the moment a live Run loses people. Read here rather than
// in a new cron so it inherits this route's schedule, budget, heartbeat and send gates. An event is
// eligible for 21 days after it starts; one dedupe key per address per event keeps it to one send, and
// details.replaySentAt records that the pass ran so a later hour skips the event's reads entirely.

import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { eventInstant } from '@/lib/time/zone'
import { sendCredentialEmail, sendEventReplayEmail, sendMadeItEmail } from '@/lib/email'
import { releaseLifecycleSend, reserveLifecycleSend } from '@/lib/lifecycle/cap-io'
import { issueAttendedForRun } from '@/lib/courses/credentials'
import { runKeyOf } from '@/lib/events/run-series'
import { courseHref } from '@/lib/courses/tracks'
import { isSuppressed } from '@/lib/suppression'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { buildUnsubscribeUrl } from '@/lib/unsubscribe-tokens'
import { formatAbsolute } from '@/lib/events/follower-reminders'
import { bringAFriendUrl, madeItUrl, type SeatKind } from '@/lib/events/made-it'
import { rejectUnauthorizedCron } from '@/lib/cron-auth'
import { withCronHeartbeat } from '@/lib/observability/cron-heartbeat'
import { cronBudget } from '@/lib/cron/budget'
import { log } from '@/lib/log'

export const dynamic = 'force-dynamic'

const HOUR = 60 * 60 * 1000
/** Assumed length of an event with no ends_at. */
const DEFAULT_LENGTH_MS = 2 * HOUR
/** The follow-up goes out between these two ages of the event's end. */
const AFTER_END_MIN_MS = 2 * HOUR
const AFTER_END_MAX_MS = 26 * HOUR

type EventRow = {
  id: string
  title: string
  slug: string
  starts_at: string
  ends_at: string | null
  time_zone: string | null
  is_cancelled: boolean
  scope_circle_id: string | null
  parent_event_id: string | null
  host_space_id: string | null
}

type NextGathering = { title: string; whenAbsolute: string; url: string; shareUrl: string }

/** The member-side dedupe key: one "Did you make it?" per member per event. */
export function memberMadeItKey(eventId: string, profileId: string): string {
  return `made-it:${eventId}:${profileId}`
}

/** Pure: is this event's end inside the follow-up window at `now`? */
export function followUpDue(ev: Pick<EventRow, 'starts_at' | 'ends_at' | 'time_zone'>, now: Date): boolean {
  const end = ev.ends_at
    ? eventInstant(ev.ends_at, ev.time_zone)
    : (() => {
        const start = eventInstant(ev.starts_at, ev.time_zone)
        return start ? new Date(start.getTime() + DEFAULT_LENGTH_MS) : null
      })()
  if (!end) return false
  const age = now.getTime() - end.getTime()
  return age >= AFTER_END_MIN_MS && age <= AFTER_END_MAX_MS
}

/** The one dedupe key per address per event. */
export function guestFollowUpKey(eventId: string, email: string): string {
  return `guest-followup:${eventId}:${email.trim().toLowerCase()}`
}

async function handler(req: NextRequest) {
  const denied = rejectUnauthorizedCron(req)
  if (denied) return denied

  const budget = cronBudget(200)
  const admin = createAdminClient()
  const now = new Date()
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'

  // Stored starts_at is wall-clock as UTC parts, so the raw value can sit up to 14h off the real
  // instant. Read a band wide enough for any zone, then decide precisely with followUpDue.
  const from = new Date(now.getTime() - AFTER_END_MAX_MS - 3 * 24 * HOUR).toISOString()
  const to = new Date(now.getTime() + 14 * HOUR).toISOString()
  // SCAN-826: the band is about four and a half days wide and due events sit near its end, so one
  // page capped at the item budget, oldest first, filled up with events that were not due and the due
  // ones never got their follow-up. Page through the whole band and keep the due ones, up to the budget.
  const PAGE = 1000
  const MAX_PAGES = 20
  const events: EventRow[] = []
  for (let page = 0; page < MAX_PAGES && events.length < budget.items; page++) {
    const { data: evRaw } = await admin
      .from('events')
      .select('id, title, slug, starts_at, ends_at, time_zone, is_cancelled, scope_circle_id, parent_event_id, host_space_id')
      .eq('is_cancelled', false)
      .gte('starts_at', from)
      .lte('starts_at', to)
      .order('starts_at', { ascending: true })
      .order('id', { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1)
    const rows = (evRaw ?? []) as unknown as EventRow[]
    for (const ev of rows) if (followUpDue(ev, now) && events.length < budget.items) events.push(ev)
    if (rows.length < PAGE) break
  }

  let sent = 0
  let processed = 0
  let stoppedOnBudget = false
  for (const ev of events) {
    if (budget.exhausted()) {
      stoppedOnBudget = true
      break
    }
    processed += 1
    const next = await nextGathering(admin, ev, now, appUrl)
    const eventUrl = `${appUrl}/events/${ev.slug}`

    // ── Guests: one note per address, with the Yes link and the Join free offer.
    const guests = new Map<string, { name: string | null; kind: SeatKind; seatId: string }>()
    const { data: rsvps } = await admin
      .from('event_rsvps')
      .select('id, guest_email, guest_name, approval_status')
      .eq('event_id', ev.id)
      .eq('status', 'going')
      .is('profile_id', null)
      .not('guest_email', 'is', null)
    for (const r of (rsvps ?? []) as { id: string; guest_email: string | null; guest_name: string | null; approval_status: string | null }[]) {
      if (!r.guest_email || r.approval_status === 'pending') continue
      guests.set(r.guest_email.trim().toLowerCase(), { name: r.guest_name, kind: 'rsvp', seatId: r.id })
    }
    const { data: tickets } = await admin
      .from('event_tickets')
      .select('id, guest_email')
      .eq('event_id', ev.id)
      .eq('status', 'succeeded')
      .is('buyer_profile_id', null)
      .not('guest_email', 'is', null)
    for (const t of (tickets ?? []) as { id: string; guest_email: string | null }[]) {
      const email = t.guest_email?.trim().toLowerCase()
      if (email && !guests.has(email)) guests.set(email, { name: null, kind: 'ticket', seatId: t.id })
    }
    for (const [email, guest] of guests) {
      if (await isSuppressed(email)) continue
      // THE CROSS-EMAIL CAP (SCAN-1364): a held note stays due, and the next hourly run inside the window retries it.
      const guestCapKey = `made_it:${guestFollowUpKey(ev.id, email)}`
      if ((await reserveLifecycleSend(admin, { recipient: email, kind: 'made_it', dedupeKey: guestCapKey })) !== 'reserved') continue
      try {
        await sendMadeItEmail({
          to: email,
          name: guest.name,
          eventTitle: ev.title,
          eventUrl,
          madeItUrl: madeItUrl(appUrl, guest.kind, guest.seatId),
          next,
          joinUrl: `${appUrl}/sign-in?next=${encodeURIComponent(`/events/${ev.slug}`)}&email=${encodeURIComponent(email)}`,
          dedupeKey: guestFollowUpKey(ev.id, email),
        })
        sent += 1
      } catch (err) {
        await releaseLifecycleSend(admin, guestCapKey)
        log.error('cron.event_followups.send_failed', { eventId: ev.id, err: String(err) })
      }
    }

    // ── Members: the same question, through the events-category send gate.
    const { data: memberRsvps } = await admin
      .from('event_rsvps')
      .select('id, profile_id, approval_status')
      .eq('event_id', ev.id)
      .eq('status', 'going')
      .not('profile_id', 'is', null)
      .limit(budget.items)
    for (const r of (memberRsvps ?? []) as { id: string; profile_id: string; approval_status: string | null }[]) {
      if (r.approval_status === 'pending' || budget.exhausted()) continue
      let memberCapKey: string | null = null
      try {
        const { data: profile } = await admin
          .from('profiles')
          .select('id, display_name, auth_user_id')
          .eq('id', r.profile_id)
          .maybeSingle()
        if (!profile?.auth_user_id) continue
        const { data: { user } } = await admin.auth.admin.getUserById(profile.auth_user_id)
        if (!user?.email) continue
        if (!(await resolveSendGate(profile.id, 'email', 'events', { email: user.email })).allowed) continue
        memberCapKey = `made_it:${memberMadeItKey(ev.id, profile.id)}`
        if ((await reserveLifecycleSend(admin, { recipient: user.email, profileId: profile.id, kind: 'made_it', dedupeKey: memberCapKey })) !== 'reserved') {
          memberCapKey = null
          continue
        }
        await sendMadeItEmail({
          to: user.email,
          name: profile.display_name,
          eventTitle: ev.title,
          eventUrl,
          madeItUrl: madeItUrl(appUrl, 'rsvp', r.id),
          next,
          unsubscribeUrl: buildUnsubscribeUrl({ baseUrl: appUrl, profileId: profile.id, category: 'events' }),
          dedupeKey: memberMadeItKey(ev.id, profile.id),
        })
        sent += 1
      } catch (err) {
        if (memberCapKey) await releaseLifecycleSend(admin, memberCapKey)
        log.error('cron.event_followups.member_send_failed', { eventId: ev.id, err: String(err) })
      }
    }
  }

  const replays = budget.exhausted() ? 0 : await sendReplays(admin, now, appUrl, budget)
  const attended = budget.exhausted() ? 0 : await issueAttended(admin, events, appUrl)

  const summary = budget.summary(processed, events.length - processed)
  log.info('cron.event_followups', { events: events.length, sent, replays, attended, stoppedOnBudget, ...summary })
  return NextResponse.json({ ok: true, events: processed, sent, replays, attended, budget: summary })
}

/**
 * ATTENDED (owner 2026-11-18). When the follow-up window reaches the LAST session of a Run (a course's live
 * sessions sharing details.runKey, lib/events/run-series.ts), everyone marked as having come to every session
 * gets the Attended credential and one email with its link. Idempotent: the credential is unique per person,
 * course and level, and the email is deduped on the credential id.
 */
async function issueAttended(admin: ReturnType<typeof createAdminClient>, due: EventRow[], appUrl: string): Promise<number> {
  let issued = 0
  const ids = due.map((e) => e.id)
  if (ids.length === 0) return 0
  const { data } = await admin.from('events').select('id, starts_at, details, journey_id').in('id', ids).not('journey_id', 'is', null)
  for (const ev of (data ?? []) as { id: string; starts_at: string; details: unknown; journey_id: string | null }[]) {
    const runKey = runKeyOf(ev.details)
    if (!runKey || !ev.journey_id) continue
    const { count } = await admin
      .from('events')
      .select('id', { count: 'exact', head: true })
      .eq('details->>runKey', runKey)
      .eq('is_cancelled', false)
      .gt('starts_at', ev.starts_at)
    if ((count ?? 0) > 0) continue
    try {
      const fresh = await issueAttendedForRun(runKey)
      const { data: plan } = await admin.from('journey_plans').select('title, slug').eq('id', ev.journey_id).maybeSingle()
      if (!plan) continue
      for (const f of fresh) {
        const { data: profile } = await admin.from('profiles').select('id, display_name, auth_user_id').eq('id', f.profileId).maybeSingle()
        if (!profile?.auth_user_id) continue
        const { data: { user } } = await admin.auth.admin.getUserById(profile.auth_user_id)
        if (!user?.email) continue
        await sendCredentialEmail({
          to: user.email,
          name: profile.display_name,
          courseTitle: plan.title,
          level: 'attended',
          credentialUrl: `${appUrl}/credentials/${f.credentialId}`,
          note: null,
          retryUrl: `${appUrl}/courses/${plan.slug}/certify`,
          courseUrl: `${appUrl}${courseHref(plan.slug)}`,
          dedupeKey: `credential:${f.credentialId}`,
        })
        issued += 1
      }
    } catch (err) {
      log.error('cron.event_followups.attended_failed', { runKey, err: String(err) })
    }
  }
  return issued
}

/** The one replay key per address per event. */
export function replayKey(eventId: string, email: string): string {
  return `replay:${eventId}:${email.trim().toLowerCase()}`
}

/** Pure: is a replay link a link we will mail? https only. */
export function replayUrlOf(details: unknown): string | null {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return null
  const d = details as Record<string, unknown>
  if (d.replaySentAt) return null
  const url = typeof d.replayUrl === 'string' ? d.replayUrl.trim() : ''
  return /^https:\/\/\S+$/i.test(url) ? url : null
}

async function sendReplays(
  admin: ReturnType<typeof createAdminClient>,
  now: Date,
  appUrl: string,
  budget: ReturnType<typeof cronBudget>,
): Promise<number> {
  const since = new Date(now.getTime() - 21 * 24 * HOUR).toISOString()
  const { data } = await admin
    .from('events')
    .select('id, title, slug, starts_at, details, journey_id')
    .eq('is_cancelled', false)
    .not('details->>replayUrl', 'is', null)
    .is('details->>replaySentAt', null)
    .gte('starts_at', since)
    .lte('starts_at', now.toISOString())
    .limit(20)
  let sent = 0
  for (const ev of (data ?? []) as { id: string; title: string; slug: string; starts_at: string; details: unknown; journey_id: string | null }[]) {
    if (budget.exhausted()) break
    const replayUrl = replayUrlOf(ev.details)
    if (!replayUrl) continue
    const eventUrl = `${appUrl}/events/${ev.slug}`
    // The next session of the same course, when the event belongs to one: "your seat is saved".
    let next: { title: string; whenAbsolute: string; url: string } | null = null
    if (ev.journey_id) {
      const { data: n } = await admin
        .from('events')
        .select('title, slug, starts_at, time_zone')
        .eq('journey_id', ev.journey_id)
        .eq('is_cancelled', false)
        .gt('starts_at', ev.starts_at)
        .order('starts_at', { ascending: true })
        .limit(1)
      const row = (n ?? [])[0] as { title: string; slug: string; starts_at: string; time_zone: string | null } | undefined
      if (row) next = { title: row.title, whenAbsolute: formatAbsolute(row.starts_at, row.time_zone), url: `${appUrl}/events/${row.slug}` }
    }
    const { data: seats } = await admin
      .from('event_rsvps')
      .select('profile_id, guest_email, approval_status')
      .eq('event_id', ev.id)
      .in('status', ['going', 'waitlist'])
    for (const seat of (seats ?? []) as { profile_id: string | null; guest_email: string | null; approval_status: string | null }[]) {
      if (seat.approval_status === 'pending' || budget.exhausted()) continue
      try {
        if (seat.profile_id) {
          const { data: profile } = await admin.from('profiles').select('id, auth_user_id').eq('id', seat.profile_id).maybeSingle()
          if (!profile?.auth_user_id) continue
          const { data: { user } } = await admin.auth.admin.getUserById(profile.auth_user_id)
          if (!user?.email) continue
          if (!(await resolveSendGate(profile.id, 'email', 'events', { email: user.email })).allowed) continue
          await sendEventReplayEmail({
            to: user.email,
            eventTitle: ev.title,
            eventUrl,
            replayUrl,
            next,
            unsubscribeUrl: buildUnsubscribeUrl({ baseUrl: appUrl, profileId: profile.id, category: 'events' }),
            dedupeKey: replayKey(ev.id, user.email),
          })
        } else if (seat.guest_email) {
          const email = seat.guest_email.trim().toLowerCase()
          if (await isSuppressed(email)) continue
          await sendEventReplayEmail({ to: email, eventTitle: ev.title, eventUrl, replayUrl, next, dedupeKey: replayKey(ev.id, email) })
        } else continue
        sent += 1
      } catch (err) {
        log.error('cron.event_followups.replay_send_failed', { eventId: ev.id, err: String(err) })
      }
    }
    // Recorded only when the pass finished this event's seats inside the budget; an interrupted pass
    // re-reads next hour and the dedupe keys skip whoever already has it.
    if (!budget.exhausted()) {
      const details = { ...(ev.details as Record<string, unknown>), replaySentAt: now.toISOString() }
      await admin.from('events').update({ details: details as never }).eq('id', ev.id)
    }
  }
  return sent
}

/**
 * The group's next gathering: the same Circle's, else the same series', else the same Space's,
 * whichever is soonest after now. Null when there is none.
 */
async function nextGathering(
  admin: ReturnType<typeof createAdminClient>,
  ev: EventRow,
  now: Date,
  appUrl: string,
): Promise<NextGathering | null> {
  const scopes: [string, string | null][] = [
    ['scope_circle_id', ev.scope_circle_id],
    ['parent_event_id', ev.parent_event_id],
    ['host_space_id', ev.host_space_id],
  ]
  for (const [column, value] of scopes) {
    if (!value) continue
    const { data } = await admin
      .from('events')
      .select('title, slug, starts_at, time_zone')
      .eq(column as 'scope_circle_id', value)
      .eq('is_cancelled', false)
      .neq('id', ev.id)
      .gte('starts_at', now.toISOString())
      .order('starts_at', { ascending: true })
      .limit(1)
    const row = (data ?? [])[0] as unknown as { title: string; slug: string; starts_at: string; time_zone: string | null } | undefined
    if (row) {
      return {
        title: row.title,
        whenAbsolute: formatAbsolute(row.starts_at, row.time_zone),
        url: `${appUrl}/events/${row.slug}`,
        shareUrl: bringAFriendUrl(appUrl, row.slug),
      }
    }
  }
  return null
}

export const GET = withCronHeartbeat('event-followups', handler)
