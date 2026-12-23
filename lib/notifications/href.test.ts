import { describe, it, expect } from 'vitest'
import { notificationHref, NOTIFICATION_FALLBACK_HREF } from './href'
import type { NotificationItem } from '@/lib/notifications-map'

// Every `reference_type` the app can WRITE is covered here, one case per writer, so a new
// notification kind that lands on the catch-all shows up as a missing row rather than as a
// member clicking a notice and arriving on /feed.

const UUID = '3f6c1b2a-9d4e-4c7b-8a1f-2e5d0c9b7a63'

function notif(over: Partial<NotificationItem> = {}): NotificationItem {
  return {
    id: 'n1',
    type: 'mention',
    reference_type: 'post',
    reference_id: 'post-1',
    body: 'mentioned you',
    read_at: null,
    created_at: '2026-08-11T00:00:00Z',
    actor: { id: 'a1', display_name: 'Ada', handle: 'ada', avatar_url: null },
    ...over,
  }
}

describe('notificationHref', () => {
  it('deep-links a post mention to the feed anchor rather than the bare feed', () => {
    expect(notificationHref(notif({ reference_type: 'post', reference_id: 'p9' }))).toBe('/feed#post-p9')
  })

  it('falls back to the feed for a post row with no id', () => {
    expect(notificationHref(notif({ reference_type: 'post', reference_id: null }))).toBe('/feed')
  })

  it('keeps both halves of the friend handshake on the friends screen', () => {
    expect(notificationHref(notif({ type: 'friend_request', reference_type: 'profile', reference_id: 'a1' })))
      .toBe('/network/friends')
    expect(notificationHref(notif({ type: 'friend_accepted', reference_type: 'profile', reference_id: 'a1' })))
      .toBe('/network/friends')
  })

  it('routes a guestbook bell that stores the owner\'s profile id to their own profile, never /people/<uuid> (LIVE-3191)', () => {
    expect(notificationHref(notif({ type: 'guestbook_signed', reference_type: 'guestbook', reference_id: UUID })))
      .toBe('/profile#guestbook')
  })

  it('routes a guestbook note to the owner\'s own guestbook by handle (ADR-1279)', () => {
    expect(notificationHref(notif({ type: 'guestbook_signed', reference_type: 'guestbook', reference_id: 'ada' })))
      .toBe('/people/ada#guestbook')
    expect(notificationHref(notif({ type: 'guestbook_signed', reference_type: 'guestbook', reference_id: null })))
      .toBe('/settings/profile')
  })

  it('routes a profile reference to that person by handle (gift, referral, welcome, nudge)', () => {
    expect(notificationHref(notif({ type: 'gift_received', reference_type: 'profile', reference_id: 'a1' })))
      .toBe('/people/ada')
    expect(notificationHref(notif({ type: 'referral', reference_type: 'profile', reference_id: 'a1' })))
      .toBe('/people/ada')
  })

  it('falls back to the member index when the row carries no actor handle', () => {
    expect(notificationHref(notif({ reference_type: 'profile', reference_id: 'a1', actor: null }))).toBe('/people')
    expect(
      notificationHref(
        notif({
          reference_type: 'profile',
          reference_id: 'a1',
          actor: { id: 'a1', display_name: '', handle: '', avatar_url: null },
        }),
      ),
    ).toBe('/people')
  })

  it('sends a slug-referenced Space notice to the Space root, never the retiring Community tab (ADR-1091 C3.2)', () => {
    expect(notificationHref(notif({ type: 'space_update', reference_type: 'space', reference_id: 'the-roastery' })))
      .toBe('/spaces/the-roastery')
  })

  it('does NOT build a slug route from a Space id: the billing notice lands on Spaces you run', () => {
    // app/api/cron/billing-renewals writes the Space UUID, not the slug. Interpolating it into
    // /spaces/<slug> is a guaranteed 404 for the Space's owner and admins.
    expect(notificationHref(notif({ type: 'billing_renewal', reference_type: 'space', reference_id: UUID })))
      .toBe('/spaces/operating')
  })

  it('opens a Dispatch and a support reply on their own page', () => {
    expect(notificationHref(notif({ type: 'dispatch', reference_type: 'dispatch', reference_id: 'd1' })))
      .toBe('/nearby/d1')
    expect(notificationHref(notif({ type: 'support_reply', reference_type: 'support_ticket', reference_id: 't1' })))
      .toBe('/support/t1')
  })

  it('opens a practice notice on the practice itself (the route is id-addressed)', () => {
    expect(notificationHref(notif({ type: 'practice_term_complete', reference_type: 'practice', reference_id: UUID })))
      .toBe(`/practices/${UUID}`)
  })

  it('opens a disputed payment in the staff payment finder, searched by its Stripe id (LIVE-2552)', () => {
    expect(notificationHref(notif({ type: 'payment_disputed', reference_type: 'payment', reference_id: 'pi_3UgGl8Phy' })))
      .toBe('/admin/payments?q=pi_3UgGl8Phy')
    expect(notificationHref(notif({ type: 'payment_disputed', reference_type: 'payment', reference_id: null })))
      .toBe('/admin/payments')
  })

  it('opens a Household bundle seat offer on the plan settings, where the seat is answered', () => {
    // The invite id is a UUID and no page is keyed on it, so the notice lands on the surface that
    // renders the accept/decline controls (ADR-370).
    expect(notificationHref(notif({ type: 'bundle_seat_invite', reference_type: 'bundle_invite', reference_id: UUID })))
      .toBe('/settings#plan')
  })

  it('opens an inbound conversation reply on that thread in the workspace', () => {
    expect(notificationHref(notif({ type: 'conversation_reply', reference_type: 'conversation', reference_id: UUID })))
      .toBe(`/admin/crm/conversations?id=${UUID}`)
  })

  it('encodes the conversation id into the query', () => {
    expect(notificationHref(notif({ reference_type: 'conversation', reference_id: 'a b&c' })))
      .toBe('/admin/crm/conversations?id=a%20b%26c')
  })

  // EMAIL-074. notifyConversationReply rings a leader for a leader's thread and a Space owner or
  // agent for a Space-lane thread. Neither is staff, so neither bell may land under /admin.
  it("opens a leader's reply bell in their own inbox on that thread", () => {
    expect(notificationHref(notif({ type: 'conversation_reply', reference_type: 'leader_conversation', reference_id: UUID })))
      .toBe(`/lead/inbox?id=${UUID}`)
    expect(notificationHref(notif({ reference_type: 'leader_conversation', reference_id: null }))).toBe('/lead/inbox')
  })

  it("sends a Space-lane reply bell through the Spaces-you-run hub, which forwards to that Space's conversations", () => {
    expect(notificationHref(notif({ type: 'conversation_reply', reference_type: 'space_conversation', reference_id: UUID })))
      .toBe(`/spaces/operating?conversation=${UUID}`)
    expect(notificationHref(notif({ reference_type: 'space_conversation', reference_id: null }))).toBe('/spaces/operating')
  })

  it('never lands a leader or Space owner reply bell anywhere under /admin', () => {
    for (const reference_type of ['leader_conversation', 'space_conversation']) {
      for (const reference_id of [null, UUID]) {
        expect(notificationHref(notif({ type: 'conversation_reply', reference_type, reference_id })).startsWith('/admin')).toBe(false)
      }
    }
  })

  // LIVE-505. Both writers of a `contact` row (lib/crm/lead-notify, lib/crm/inbox) set
  // recipient_id to the Space OWNER, an ordinary member, so the staff roster bounced every
  // recipient this row has. Both writers get a case here, which is what this file's
  // one-case-per-writer rule asks for and what was missing for the contact-form half.
  it('sends both contact bells to the Spaces the owner runs, not the staff roster', () => {
    expect(notificationHref(notif({ type: 'crm_inbound_reply', reference_type: 'contact', reference_id: UUID })))
      .toBe('/spaces/operating')
    expect(notificationHref(notif({ type: 'crm_contact_form', reference_type: 'contact', reference_id: UUID })))
      .toBe('/spaces/operating')
  })

  // The consequence, stated as the thing that was actually broken: a Space owner must never be
  // handed a destination under /admin, because requireAdmin bounces them off it. This fails if
  // the arm is pointed back at any staff console, not just at the one path it used to use.
  it('never lands an owner-addressed contact bell anywhere under /admin', () => {
    for (const type of ['crm_contact_form', 'crm_inbound_reply']) {
      const href = notificationHref(notif({ type, reference_type: 'contact', reference_id: UUID }))
      expect(href.startsWith('/admin')).toBe(false)
    }
  })

  it('sends a deal thread bell to the Spaces the owner runs (LIVE-2527)', () => {
    expect(notificationHref(notif({ type: 'item_comment', reference_type: 'deal', reference_id: UUID })))
      .toBe('/spaces/operating')
  })

  it('sends Circle and membership notices to the Circles index (both reference a UUID)', () => {
    expect(notificationHref(notif({ type: 'achievement', reference_type: 'circle', reference_id: UUID })))
      .toBe('/circles')
    expect(notificationHref(notif({ type: 'lifecycle_day1', reference_type: 'membership', reference_id: UUID })))
      .toBe('/circles')
  })

  it('sends slug-addressed Events and Journeys to their index', () => {
    expect(notificationHref(notif({ type: 'cohost_invite', reference_type: 'event', reference_id: UUID })))
      .toBe('/events')
    expect(notificationHref(notif({ type: 'journey_next_step', reference_type: 'journey', reference_id: UUID })))
      .toBe('/journeys')
  })

  it('falls back to the feed for an unknown or absent reference_type', () => {
    expect(notificationHref(notif({ reference_type: 'something_new', reference_id: 'x' })))
      .toBe(NOTIFICATION_FALLBACK_HREF)
    expect(notificationHref(notif({ reference_type: null, reference_id: null }))).toBe(NOTIFICATION_FALLBACK_HREF)
  })

  it('never emits the retired Space Community path from any case (ADR-1091 C3.2: C3.4 deletes the route)', () => {
    const types = [
      'post', 'profile', 'space', 'dispatch', 'support_ticket', 'practice',
      'conversation', 'contact', 'circle', 'membership', 'event', 'journey', 'bundle_invite', null,
    ]
    for (const reference_type of types) {
      for (const reference_id of [null, UUID, 'a-slug']) {
        expect(notificationHref(notif({ reference_type, reference_id }))).not.toContain('/community')
      }
    }
  })

  it('never returns an empty or relative path', () => {
    const types = [
      'post', 'profile', 'space', 'dispatch', 'support_ticket', 'practice',
      'conversation', 'contact', 'circle', 'membership', 'event', 'journey', 'bundle_invite', null,
    ]
    for (const reference_type of types) {
      for (const reference_id of [null, '', '  ', UUID, 'a-slug']) {
        const href = notificationHref(notif({ reference_type, reference_id }))
        expect(href.startsWith('/')).toBe(true)
        expect(href).not.toMatch(/\/(undefined|null)\b/)
        expect(href).not.toMatch(/\/\//)
      }
    }
  })
  it('opens a tagged Plan through the Spaces hub, which resolves the team (LIVE-2524)', () => {
    expect(notificationHref(notif({ reference_type: 'plan', reference_id: UUID }))).toBe(`/spaces/operating?plan=${UUID}`)
    expect(notificationHref(notif({ reference_type: 'plan', reference_id: 'a-slug' }))).toBe('/spaces/operating')
    expect(notificationHref(notif({ reference_type: 'plan', reference_id: null }))).toBe('/spaces/operating')
  })
  it('opens the Space bookings list for a booking notice (BOOK-026)', () => {
    expect(notificationHref(notif({ type: 'booking_requested', reference_type: 'booking', reference_id: 'hq' }))).toBe('/spaces/hq/settings/offerings?tab=bookings')
    expect(notificationHref(notif({ type: 'booking_confirmed', reference_type: 'booking', reference_id: null }))).toBe('/spaces/operating')
    // The bell stores the Space id (reference_id is a uuid column); an id is not routable, so it opens the hub.
    expect(notificationHref(notif({ type: 'booking_confirmed', reference_type: 'booking', reference_id: '868b093d-ea57-4bca-b2b3-f549248582ca' }))).toBe('/spaces/operating')
  })
  it('opens your own memberships for a notice about one', () => {
    expect(notificationHref(notif({ type: 'membership_place_open', reference_type: 'space_membership', reference_id: UUID }))).toBe('/settings#memberships')
  })
  it('opens the listing a question was asked on', () => {
    expect(notificationHref(notif({ type: 'item_comment', reference_type: 'classified_listing', reference_id: UUID }))).toBe(`/classifieds/${UUID}`)
    expect(notificationHref(notif({ type: 'item_comment', reference_type: 'housing_listing', reference_id: UUID }))).toBe(`/housing/${UUID}`)
  })
})
