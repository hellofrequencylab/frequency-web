import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  LEAD_DOORS,
  isLeadDoor,
  doorLabel,
  isMailableDoor,
  consentStateForDoor,
  memberJoinConsent,
  normalizeEmail,
  normalizePhoneKey,
  encodeLeadGrab,
  parseLeadGrab,
  buildEntryPointRow,
  captureLead,
  captureLeadMagnet,
  captureEventLead,
  captureShareBack,
  captureWarmIntro,
  acceptWarmIntro,
  shouldAskKeepInTouch,
  keepInTouchFromProgram,
  type PendingLeadGrab,
} from './lead-capture'
import { keepInTouchQuestion } from './keep-in-touch-copy'

// A recording mock of the service-role admin client: every from() spins a fresh chainable/awaitable
// builder that records the (method, args) sequence it received, so a test can assert HOW a query was
// scoped. maybeSingle()/await resolve to a canned row per table (the 'contacts' row is already in
// 'space-1', so captureLead takes the existing-row path — no inserts, no root lookup needed).
const { chains } = vi.hoisted(() => ({ chains: [] as Array<{ table: string; calls: Array<[string, unknown[]]> }> }))

vi.mock('@/lib/supabase/admin', () => {
  const rowFor = (table: string): unknown => {
    if (table === 'contacts')
      return { id: 'c1', email: 'jo@example.com', space_id: 'space-1', profile_id: null, consent_state: 'unknown', display_name: null, meta: {} }
    if (table === 'spaces') return { id: 'root-1' }
    return { id: `${table}-1` }
  }
  const makeBuilder = (table: string): unknown => {
    const chain = { table, calls: [] as Array<[string, unknown[]]> }
    chains.push(chain)
    const result = { data: rowFor(table), error: null }
    const p: unknown = new Proxy(
      {},
      {
        get(_t, prop: string) {
          if (prop === 'then') return (resolve: (v: unknown) => unknown) => resolve(result)
          if (prop === 'maybeSingle' || prop === 'single') return () => Promise.resolve(result)
          return (...args: unknown[]) => {
            chain.calls.push([prop, args])
            return p
          }
        },
      },
    )
    return p
  }
  return { createAdminClient: () => ({ from: (t: string) => makeBuilder(t) }) }
})

const { recordInteraction } = vi.hoisted(() => ({
  recordInteraction: vi.fn(async (_input: unknown, _spaceId?: string | null) => ({ id: 'int-1' })),
}))
vi.mock('@/lib/crm/interactions', () => ({ recordContactInteraction: recordInteraction }))

// LIVE-2590: the keep-in-touch yes writes a permission record and checks suppression. Both are spied
// here so the test can read what was recorded; nothing else in this file reaches either.
const { recordConsent, suppressed } = vi.hoisted(() => ({
  recordConsent: vi.fn(async (_input: Record<string, unknown>) => true),
  suppressed: { value: false },
}))
vi.mock('@/lib/email-studio/consent', () => ({ recordContactConsent: recordConsent }))
vi.mock('@/lib/suppression', () => ({ isSuppressed: async () => suppressed.value }))

// PURE-engine tests for the capture-now / claim-on-join lead-grab engine (CRM Phase 3). These lock the
// three invariants the DB also enforces: entry-point immutability (a set-once, well-formed door row),
// deterministic dedupe/claim keys (email + phone), and the consent posture (capture != marketing
// consent unless the door is consent-native). No IO — network-free.

describe('door taxonomy', () => {
  it('recognizes exactly the eight doors', () => {
    expect([...LEAD_DOORS]).toEqual([
      'space_qr',
      'warm_intro',
      'event',
      'lead_magnet',
      'share_back',
      'contact_form',
      'website_booking',
      // LIVE-2590 (owner ruling 2026-11-29): a Space's free Journey or Practice asks to keep in touch.
      'free_program',
    ])
    for (const d of LEAD_DOORS) expect(isLeadDoor(d)).toBe(true)
    expect(isLeadDoor('nope')).toBe(false)
    expect(isLeadDoor(null)).toBe(false)
    expect(doorLabel('space_qr')).toBe('QR scan')
    expect(doorLabel('contact_form')).toBe('Contact form')
  })
})

describe('consent posture (capture != marketing consent)', () => {
  it('a Space-QR grab is NOT mailable, offer or not; only a tick is (LIVE-4682)', () => {
    expect(isMailableDoor('space_qr')).toBe(false)
    expect(isMailableDoor('space_qr', { offerUnlocked: true })).toBe(false)
    expect(isMailableDoor('space_qr', { optedIn: true })).toBe(true)
  })

  it('a lead magnet is consent-native (mailable); event + share-back are not', () => {
    expect(isMailableDoor('lead_magnet')).toBe(true)
    expect(isMailableDoor('event')).toBe(false)
    expect(isMailableDoor('share_back')).toBe(false)
  })

  it('a warm intro is mailable only once accepted (double opt-in)', () => {
    expect(isMailableDoor('warm_intro')).toBe(false)
    expect(isMailableDoor('warm_intro', { introAccepted: true })).toBe(true)
  })

  // THE CONTACT FORM'S WHOLE CONSENT STORY. Writing to a Space is not asking to be marketed at, so
  // the door is NOT consent-native: the sender's own tick on the form is the only thing that lifts
  // it. Same shape as the two conditional doors above (offerUnlocked / introAccepted), deliberately
  // — a new door must not invent a second way to express consent.
  it('a contact form is mailable ONLY when the sender ticked the box', () => {
    expect(isMailableDoor('contact_form')).toBe(false)
    expect(isMailableDoor('contact_form', { optedIn: false })).toBe(false)
    expect(isMailableDoor('contact_form', { optedIn: true })).toBe(true)
  })

  // LIVE-835: a website booking carries the same box. Booking a time is not asking for mail.
  it('a website booking is mailable ONLY when the guest ticked the box', () => {
    expect(doorLabel('website_booking')).toBe('Website booking')
    expect(isMailableDoor('website_booking')).toBe(false)
    expect(isMailableDoor('website_booking', { optedIn: true })).toBe(true)
    expect(consentStateForDoor('website_booking', 'unsubscribed', { optedIn: true })).toBe('unsubscribed')
  })

  it('an unticked contact form seals an unknown lead; a ticked one subscribes', () => {
    expect(consentStateForDoor('contact_form', 'unknown')).toBe('unknown')
    expect(consentStateForDoor('contact_form', 'unknown', { optedIn: true })).toBe('subscribed')
  })

  // The opt-out is permanent and outranks the tick: someone who unsubscribed and later sends a
  // message with the box ticked must NOT be resurrected onto the mailing list.
  it('a ticked box never resurrects an unsubscribed lead', () => {
    expect(consentStateForDoor('contact_form', 'unsubscribed', { optedIn: true })).toBe('unsubscribed')
  })

  it('default sealed lead stays unknown; mailable door lifts unknown -> subscribed', () => {
    expect(consentStateForDoor('space_qr', 'unknown')).toBe('unknown')
    expect(consentStateForDoor('lead_magnet', 'unknown')).toBe('subscribed')
    expect(consentStateForDoor('space_qr', 'unknown', { offerUnlocked: true })).toBe('unknown')
    expect(consentStateForDoor('space_qr', 'unknown', { optedIn: true })).toBe('subscribed')
  })

  it('NEVER re-subscribes an unsubscribed lead and never downgrades a subscriber', () => {
    expect(consentStateForDoor('lead_magnet', 'unsubscribed')).toBe('unsubscribed')
    expect(consentStateForDoor('space_qr', 'unsubscribed', { offerUnlocked: true })).toBe('unsubscribed')
    expect(consentStateForDoor('event', 'subscribed')).toBe('subscribed')
  })

  // A membership JOIN is affirmative opt-in (ADR-797), a stronger signal than a lead-grab door: it lifts
  // unknown -> subscribed, but the hard opt-out is still permanent.
  it('a membership join opts in from unknown, but never resurrects a hard opt-out', () => {
    expect(memberJoinConsent('unknown')).toBe('subscribed')
    expect(memberJoinConsent()).toBe('subscribed') // default (no prior row) opts in
    expect(memberJoinConsent('subscribed')).toBe('subscribed')
    expect(memberJoinConsent('unsubscribed')).toBe('unsubscribed') // permanence wins
  })
})

describe('deterministic dedupe + claim keys', () => {
  it('normalizes email to a lowercased trimmed key, rejecting non-addresses', () => {
    expect(normalizeEmail('  Jo@Example.COM ')).toBe('jo@example.com')
    expect(normalizeEmail('not-an-email')).toBeNull()
    expect(normalizeEmail('')).toBeNull()
    expect(normalizeEmail(null)).toBeNull()
  })

  it('phone key is the last 10 digits regardless of formatting / country code', () => {
    expect(normalizePhoneKey('+1 (415) 555-0134')).toBe('4155550134')
    expect(normalizePhoneKey('415.555.0134')).toBe('4155550134')
    expect(normalizePhoneKey('555-0134')).toBe('5550134')
    expect(normalizePhoneKey('')).toBeNull()
    // the same human number in two formats resolves to ONE key (dedupe correctness)
    expect(normalizePhoneKey('001-415-555-0134')).toBe(normalizePhoneKey('(415) 555 0134'))
  })
})

describe('pending lead-grab cookie round-trip', () => {
  it('encodes + parses a valid grab', () => {
    const grab: PendingLeadGrab = { s: 'space-1', d: 'space_qr', c: 'code-1', w: 'The Lab', by: 'owner-1', o: true, l: 'Free class' }
    const enc = encodeLeadGrab(grab)
    expect(enc.length).toBeGreaterThan(0)
    expect(parseLeadGrab(enc)).toEqual(grab)
  })

  it('rejects a grab with no space or a bad door', () => {
    expect(encodeLeadGrab({ s: '', d: 'space_qr' } as PendingLeadGrab)).toBe('')
    expect(encodeLeadGrab({ s: 'x', d: 'bogus' } as unknown as PendingLeadGrab)).toBe('')
    expect(parseLeadGrab('')).toBeNull()
    expect(parseLeadGrab('not-json')).toBeNull()
    expect(parseLeadGrab(encodeURIComponent(JSON.stringify({ s: 'x', d: 'bogus' })))).toBeNull()
  })
})

describe('immutable entry-point row (set-once, well-formed)', () => {
  it('builds a normalized row and is deterministic for the same input', () => {
    const input = {
      spaceId: 'space-1',
      contactId: 'contact-1',
      door: 'space_qr' as const,
      label: '  Free  class  ',
      where: '  The Lab  ',
      capturedByProfileId: 'owner-1',
      codeId: 'code-1',
    }
    const a = buildEntryPointRow(input)
    const b = buildEntryPointRow(input)
    expect(a).toEqual(b)
    expect(a?.kind).toBe('space_qr')
    expect(a?.label).toBe('Free class')
    expect(a?.captured_where).toBe('The Lab')
    expect(a?.space_id).toBe('space-1')
    expect(a?.contact_id).toBe('contact-1')
  })

  it('falls back to the door label and null met-context when unset', () => {
    const row = buildEntryPointRow({ spaceId: 's', contactId: 'c', door: 'lead_magnet' })
    expect(row?.label).toBe('Lead magnet')
    expect(row?.captured_where).toBeNull()
    expect(row?.captured_by_profile_id).toBeNull()
    expect(row?.code_id).toBeNull()
  })

  it('returns null for an invalid input (missing ids or unknown door)', () => {
    expect(buildEntryPointRow({ spaceId: '', contactId: 'c', door: 'space_qr' })).toBeNull()
    expect(buildEntryPointRow({ spaceId: 's', contactId: '', door: 'space_qr' })).toBeNull()
    expect(buildEntryPointRow({ spaceId: 's', contactId: 'c', door: 'bogus' as unknown as never })).toBeNull()
  })
})

// Per-space contact tenancy (ADR-624): the email lookup behind captureLead MUST be scoped to the
// capture's space_id. Under the per-space unique index an unscoped email lookup can span Spaces and
// throw on a multi-row address, so this locks the scope in.
describe('findContactByEmail is space-scoped (per-space tenancy, ADR-624)', () => {
  beforeEach(() => {
    chains.length = 0
  })

  it('scopes the contacts email lookup to the capture space_id (never an unscoped email match)', async () => {
    await captureLead({ spaceId: 'space-1', door: 'lead_magnet', email: 'Jo@Example.com' })

    // The lookup chain is the `contacts` query that matched on email. It must ALSO have filtered space_id.
    // The email match is a case-INSENSITIVE `.ilike` on the escaped, lowercased address: the column can
    // carry a mixed-case value (an OAuth signup / import path stores it un-normalized), and uniqueness is
    // on lower(email), so an exact `.eq` would miss a stored `Jo@Example.com`. escapeLike neutralizes the
    // `%`/`_` wildcards so the address still matches literally.
    const lookup = chains.find(
      (c) => c.table === 'contacts' && c.calls.some(([m, a]) => m === 'ilike' && (a as unknown[])[0] === 'email'),
    )
    expect(lookup, 'expected a contacts email lookup to have run').toBeTruthy()
    const eqCalls = lookup!.calls.filter(([m]) => m === 'eq')
    expect(eqCalls).toContainEqual(['eq', ['space_id', 'space-1']])
    // And the case-insensitive email match is present on the same chain (scope + email dedupe together).
    expect(lookup!.calls).toContainEqual(['ilike', ['email', 'jo@example.com']])
  })
})

// The four front-door WRAPPERS (doors 2 to 5) each pre-set the door + consent posture, so the surface
// on top calls one function. These lock what CONSENT each writes onto the sealed lead: capture !=
// marketing consent, except the consent-native lead magnet. The mocked contacts row starts 'unknown'.
describe('front-door wrappers seal the right consent (doors 2 to 5)', () => {
  beforeEach(() => {
    chains.length = 0
  })

  /** Any consent_state written onto a `contacts` UPDATE across the recorded chains. */
  const consentWrites = (): string[] => {
    const out: string[] = []
    for (const c of chains) {
      if (c.table !== 'contacts') continue
      for (const [method, args] of c.calls) {
        if (method === 'update') {
          const patch = args[0] as Record<string, unknown>
          if (patch && typeof patch === 'object' && 'consent_state' in patch) out.push(String(patch.consent_state))
        }
      }
    }
    return out
  }

  it('lead magnet is consent-native: it lifts the sealed lead to subscribed (mailable)', async () => {
    const res = await captureLeadMagnet({ spaceId: 'space-1', email: 'jo@example.com', magnetLabel: 'Guide' })
    expect(res).not.toBeNull()
    expect(consentWrites()).toContain('subscribed')
  })

  it('event capture is NOT mailable: the sealed lead stays unknown (no consent lift)', async () => {
    await captureEventLead({ spaceId: 'space-1', email: 'jo@example.com', eventTitle: 'Sunday Sit', tier: 'attended' })
    expect(consentWrites()).not.toContain('subscribed')
  })

  it('share-back is NOT mailable: a swap does not subscribe anyone', async () => {
    await captureShareBack({ spaceId: 'space-1', email: 'jo@example.com' })
    expect(consentWrites()).not.toContain('subscribed')
  })

  it('warm intro capture is NOT mailable until accepted (double opt-in)', async () => {
    const res = await captureWarmIntro({ spaceId: 'space-1', email: 'jo@example.com', vouchedByProfileId: 'owner-1' })
    expect(res).not.toBeNull()
    expect(consentWrites()).not.toContain('subscribed')
  })
})

// FIX: the "Lead captured via …" timeline row was silently dropped because owner_profile_id (a NOT-NULL
// FK to profiles.id) was set to the SPACE id, which is never a profile id — the INSERT always violated the
// FK and was swallowed. The row must carry a REAL profile id (the staff attributor, else the Space owner),
// or be skipped when neither exists (so we never insert a guaranteed-failing FK-violating row).
describe('capture interaction carries a real profile owner_profile_id (FK-safe), never the space id', () => {
  beforeEach(() => {
    chains.length = 0
    recordInteraction.mockClear()
  })

  it('uses the staff attributor (capturedByProfileId) as owner_profile_id — a profile id, not the space id', async () => {
    await captureLead({ spaceId: 'space-1', door: 'event', email: 'jo@example.com', capturedByProfileId: 'prof-9' })
    expect(recordInteraction).toHaveBeenCalled()
    const [payload, scope] = recordInteraction.mock.calls.at(-1) as [{ ownerProfileId: string }, string]
    expect(payload.ownerProfileId).toBe('prof-9')
    expect(payload.ownerProfileId).not.toBe('space-1')
    // The Space scope (2nd arg) is what the Space timeline read filters on — it stays the space id.
    expect(scope).toBe('space-1')
  })

  it('SKIPS the interaction (never an FK-violating row) when there is no attributor and the Space has no owner', async () => {
    // The mocked spaces row carries no owner_profile_id (like the platform root space), so there is no
    // real profile to own the row — recording is skipped rather than stamping the space id into the FK.
    await captureLead({ spaceId: 'space-1', door: 'event', email: 'jo@example.com' })
    expect(recordInteraction).not.toHaveBeenCalled()
  })
})

// The accept step IS the opt-in: acceptWarmIntro flips the sealed lead mailable and logs it.
describe('acceptWarmIntro flips the lead mailable + logs the accept', () => {
  beforeEach(() => {
    chains.length = 0
  })

  it('writes consent_state subscribed and logs an intro_accepted touchpoint', async () => {
    const ok = await acceptWarmIntro('space-1', 'c1')
    expect(ok).toBe(true)

    // The consent flip lands on a contacts update.
    const flipped = chains.some(
      (c) =>
        c.table === 'contacts' &&
        c.calls.some(([m, a]) => m === 'update' && (a[0] as Record<string, unknown>)?.consent_state === 'subscribed'),
    )
    expect(flipped).toBe(true)

    // The accept is logged as a touchpoint on the timeline.
    const logged = chains.some(
      (c) =>
        c.table === 'lead_touchpoints' &&
        c.calls.some(([m, a]) => m === 'insert' && JSON.stringify(a[0]).includes('intro_accepted')),
    )
    expect(logged).toBe(true)
  })
})

// LIVE-2590 (owner ruling 2026-11-29): joining a Space's free Journey or adopting its free Practice asks
// one question, "Let this Space keep in touch?". A yes makes the person that Space's contact, with a
// permission record. Permission first: the program alone never does it, and a no for good stays a no.
describe('free program keep-in-touch (LIVE-2590)', () => {
  beforeEach(() => {
    chains.length = 0
    recordConsent.mockClear()
    suppressed.value = false
  })

  it('the question names the Space, and falls back to "this Space"', () => {
    expect(keepInTouchQuestion('Temple of Aset')).toBe('Let Temple of Aset keep in touch?')
    expect(keepInTouchQuestion('  ')).toBe('Let this Space keep in touch?')
  })

  it('starting the program is not consent: only the tick makes the door mailable', () => {
    expect(isMailableDoor('free_program')).toBe(false)
    expect(isMailableDoor('free_program', { optedIn: true })).toBe(true)
    expect(consentStateForDoor('free_program', 'unknown')).toBe('unknown')
    expect(consentStateForDoor('free_program', 'unknown', { optedIn: true })).toBe('subscribed')
    expect(consentStateForDoor('free_program', 'unsubscribed', { optedIn: true })).toBe('unsubscribed')
  })

  it('asks only when a real Space is behind it and the person has not answered that Space yet', () => {
    const base = { spaceId: 's1', rootSpaceId: 'root', isSpaceOwner: false, consent: null, suppressed: false }
    expect(shouldAskKeepInTouch(base)).toBe(true)
    expect(shouldAskKeepInTouch({ ...base, consent: 'unknown' })).toBe(true)
    expect(shouldAskKeepInTouch({ ...base, spaceId: null })).toBe(false)
    expect(shouldAskKeepInTouch({ ...base, spaceId: 'root' })).toBe(false)
    expect(shouldAskKeepInTouch({ ...base, isSpaceOwner: true })).toBe(false)
    expect(shouldAskKeepInTouch({ ...base, consent: 'subscribed' })).toBe(false)
    expect(shouldAskKeepInTouch({ ...base, consent: 'unsubscribed' })).toBe(false)
    expect(shouldAskKeepInTouch({ ...base, suppressed: true })).toBe(false)
  })

  it('a yes makes the person the Space contact, subscribed, with a permission record of the question', async () => {
    const id = await keepInTouchFromProgram({ spaceId: 'space-1', profileId: 'p1', program: 'journey', label: 'Sunday Sits', pagePath: '/journeys/sunday-sits' })
    expect(id).toBe('c1')
    const update = chains
      .filter((c) => c.table === 'contacts')
      .flatMap((c) => c.calls)
      .find(([m, a]) => m === 'update' && (a[0] as Record<string, unknown>).consent_state === 'subscribed')
    expect(update).toBeTruthy()
    expect(recordConsent).toHaveBeenCalledTimes(1)
    const rec = recordConsent.mock.calls[0][0]
    expect(rec).toMatchObject({ contactId: 'c1', spaceId: 'space-1', source: 'free_program_keep_in_touch', formKey: 'journey', pagePath: '/journeys/sunday-sits' })
    expect(String(rec.wording)).toContain('keep in touch?')
    // The Space's CRM timeline shows where they came from (the mock already holds an entry point, so
    // the touch is the refresh kind).
    const touch = chains.find((c) => c.table === 'lead_touchpoints' && c.calls.some(([m]) => m === 'insert'))
    expect(touch).toBeTruthy()
  })

  it('never subscribes a suppressed address, and never writes a record for it', async () => {
    suppressed.value = true
    expect(await keepInTouchFromProgram({ spaceId: 'space-1', profileId: 'p1', program: 'practice' })).toBeNull()
    expect(recordConsent).not.toHaveBeenCalled()
  })

  it('never reaches the platform root Space', async () => {
    expect(await keepInTouchFromProgram({ spaceId: 'root-1', profileId: 'p1', program: 'practice' })).toBeNull()
    expect(recordConsent).not.toHaveBeenCalled()
  })
})
