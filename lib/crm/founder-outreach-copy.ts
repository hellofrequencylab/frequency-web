// FOUNDER OUTREACH COPY (LIVE-2932): the one source for the words Daniel's first touches and follow-ups say.
// Vera's first-touch Deal draft and the Frequency Space's personal sequences (LIVE-2930) both read these, so a
// change here changes every place a creator hears from us. Owner direction 2026-12-02: "keep it as relaxed and
// human as possible". Rules the copy keeps:
//   - from a local, about something we actually saw; one question; the first email has no booking link
//     (owner ruling 2026-12-02: the walkthrough link comes in a follow-up or after a yes). A listed event's
//     first email keeps its claim link, because the listing is theirs.
//   - CONSENT (LIVE-3252, owner 2026-12-08 after an organizer's complaint): a listed event's note says plainly
//     that we listed it, asks if that is okay, and its link shows exactly what is up with a one-tap Take it down.
//     Never tell them we put their event up as if it were a favor they had asked for.
//   - short, plain, no pitch words, no em dashes (CONTENT-VOICE), never "re:" on a first email.
//   - OPEN BETA (owner 2026-12-04: "we are in open Beta now"): the beta is open today, so no note says it is
//     coming, launching or opening on a date. "the beta is open now", never "beta launching" or a waitlist.
//   - NO MONEY WORDS (owner ruling 2026-12-02): no free, prices, trials or deadlines. Listing is always free
//     anyway; the pitch is just "hey neighbor, come check out the beta".
//   - the postal line and the friendly way out are added at send time (lib/spaces/drip-personal.ts), not here.
// Merge fields use {{double_braces}}: first_name, personal_line, event_name, claim_link, call_link. A line whose
// field is empty is dropped at send time, never sent with a bare token.

/** How we found the person, which picks the sequence. */
type FounderSequenceKey = 'listed_event' | 'private_preview' | 'come_host' | 'met' | 'venue'

interface FounderStep {
  /** Days after the first email. */
  day: number
  subject: string
  body: string
  /** Sent as a reply in the first email's thread. */
  replyInThread: boolean
}

// Daniel signs the way he really does (owner 2026-12-02: "Daniel Tyack / Founder").
const SIGN_OFF = 'Daniel Tyack\nFounder, Frequency\nfrequencylocal.com'

// Every note opens with them: "Hey", then the true thing we came across, before any ask, link or word about us
// (owner 2026-12-02 on the listed-event draft: "an INTRO email that's supposed to acknowledge her existence before
// bossing her around"). The greeting gets its own line and the personal line its own paragraph, so a line that
// opens with a capital ("Weaving qigong...") never reads "Hey Nicole, Weaving" (owner review 2026-12-21). The same shape as the Deal drawer's notes (lib/crm/deal-email-templates.ts), and every
// first note passes the same checks (lib/crm/first-touch-check.ts) in founder-outreach-copy.test.ts.
const followUps = (): FounderStep[] => [
  {
    day: 3,
    subject: '',
    replyInThread: true,
    body: [
      'Hey {{first_name}}, just floating this back up in case it got buried.',
      '',
      "If you'd like, I'm happy to show you around the beta in 15 minutes. Grab any time that suits you: {{call_link}}",
      '',
      SIGN_OFF,
    ].join('\n'),
  },
  {
    day: 7,
    subject: '',
    replyInThread: true,
    body: [
      "Hey {{first_name}}, one more thought. This winter I'm working closely with a few hosts around here, helping get things set up and hearing what they need.",
      '',
      "I think you'd be a great fit. Would you be up for it?",
      '',
      SIGN_OFF,
    ].join('\n'),
  },
  {
    day: 14,
    subject: '',
    replyInThread: true,
    body: [
      "Hey {{first_name}}, I'll leave it here so I'm not cluttering your inbox. If a local home for what you run ever sounds useful, just reply.",
      '',
      "Either way, glad you're doing what you do around here.",
      '',
      SIGN_OFF,
    ].join('\n'),
  },
]

export const FOUNDER_SEQUENCES: Record<FounderSequenceKey, { name: string; steps: FounderStep[] }> = {
  listed_event: {
    name: 'Founder outreach: we listed your event',
    steps: [
      {
        day: 0,
        subject: 'your {{event_name}}',
        replyInThread: false,
        body: [
          'Hey {{first_name}},',
          '',
          '{{personal_line}}',
          '',
          "I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and I listed your {{event_name}} on it with a link back to your page.",
          '',
          "Is that okay? Here's exactly what it shows, and you can take it down in one tap: {{claim_link}}",
          '',
          SIGN_OFF,
        ].join('\n'),
      },
      ...followUps(),
    ],
  },
  // EMAIL-125 (owner 2026-12-16, after a spam email built him a mock profile card: "do something like this for
  // businesses and events"). A FlowWeb build hunt made a PRIVATE draft of their event (LIVE-3263): only the claim
  // link opens it, nothing is public until they press Publish, and it deletes itself after a month. The note says
  // exactly that. Half of these first notes show a picture of the draft inline (the card test, owner pick on a
  // decision card 2026-12-17); the words are the same either way. Two touches only (owner 2026-12-10).
  private_preview: {
    name: 'Founder outreach: a private preview',
    steps: [
      {
        day: 0,
        subject: 'a private preview of your {{event_name}}',
        replyInThread: false,
        body: [
          'Hey {{first_name}},',
          '',
          '{{personal_line}}',
          '',
          "I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and I made a private draft of how your {{event_name}} could look on it.",
          '',
          'Only you can see it. Nothing goes up unless you press Publish, and if you do nothing it deletes itself. Want to take a peek? {{claim_link}}',
          '',
          SIGN_OFF,
        ].join('\n'),
      },
      {
        day: 3,
        subject: '',
        replyInThread: true,
        body: [
          "Hey {{first_name}}, just floating this back up in case it got buried. Your private draft is still there if you'd like a look: {{claim_link}}",
          '',
          "Either way, glad you're doing what you do around here.",
          '',
          SIGN_OFF,
        ].join('\n'),
      },
    ],
  },
  come_host: {
    name: 'Founder outreach: come host here',
    steps: [
      {
        day: 0,
        subject: 'hello from a neighbor',
        replyInThread: false,
        body: [
          'Hey {{first_name}},',
          '',
          '{{personal_line}}',
          '',
          "I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and the beta is open now.",
          '',
          "Would you want to come check it out? I'd love to see your gatherings on it.",
          '',
          SIGN_OFF,
        ].join('\n'),
      },
      ...followUps(),
    ],
  },
  met: {
    name: 'Founder outreach: good to meet you',
    steps: [
      {
        day: 0,
        subject: 'good meeting you',
        replyInThread: false,
        body: [
          'Hey {{first_name}}, good meeting you! {{personal_line}}',
          '',
          "I'm building Frequency here in North County, the beta is open now, and I'd love for you to come check it out.",
          '',
          'Want to grab a coffee sometime and shoot some ideas around?',
          '',
          SIGN_OFF,
        ].join('\n'),
      },
      ...followUps(),
    ],
  },
  venue: {
    name: 'Founder outreach: a place that hosts',
    steps: [
      {
        day: 0,
        subject: 'hello from a neighbor',
        replyInThread: false,
        body: [
          'Hey {{first_name}},',
          '',
          '{{personal_line}}',
          '',
          "I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and the beta is open now. A lot of that happens in places like yours.",
          '',
          'Want to come check it out?',
          '',
          SIGN_OFF,
        ].join('\n'),
      },
      ...followUps(),
    ],
  },
}

// A place that hosts (a cafe, a brewery, a gallery) is never sent the creator note. FlowWeb Deals all carry
// source 'flowweb', so the venue read comes from the Deal's hunt line and its title or "Organization:" line.
const VENUE_HUNT = /hunt:\s*(businesses that host|venues)/i
const VENUE_NAME =
  /\b(coffee|cafe|café|espresso|brewery|brewing|taproom|winery|wine bar|bar|pub|restaurant|bakery|bookstore|book shop|shop|boutique|market|gallery|farm|ranch|hotel|venue|hall|kitchen)\b/i

function looksLikeVenue(title: string, notes: string): boolean {
  if (VENUE_HUNT.test(notes)) return true
  const org = /^\s*organization:\s*(.+)$/im.exec(notes)?.[1] ?? ''
  return VENUE_NAME.test(title) || VENUE_NAME.test(org)
}

/**
 * Which sequence a Deal gets: a private draft we made of their event, a found event we listed, someone met, a
 * place that hosts, or an organizer we found online. Pass the Deal's title and notes when you have them, so a venue gets the venue note.
 */
export function founderSequenceForSource(
  source: string | null | undefined,
  deal: { title?: string | null; notes?: string | null; privateDraft?: boolean } = {},
): FounderSequenceKey {
  // EMAIL-125: a Deal whose found event is a live private draft gets the private preview note, whatever its source.
  if (deal.privateDraft) return 'private_preview'
  const s = (source ?? '').toLowerCase()
  if (s.includes('found_event') || s.includes('event_claim') || s === 'claim') return 'listed_event'
  if (s.includes('business_card') || s.includes('referral') || s.includes('owner_added') || s.includes('contact_form')) return 'met'
  if (looksLikeVenue(deal.title ?? '', deal.notes ?? '')) return 'venue'
  return 'come_host'
}

// ── LOADING THE SEQUENCES INTO A SPACE (LIVE-2938) ──────────────────────────────────────────────────
// The Frequency Space's automation console has a "Load founder sequences" button. It writes the
// sequences above (all four) as PERSONAL sequences from Daniel, 30 a day, created OFF, so nothing sends until Daniel has
// read one and turned it on. The steps land as ordinary steps, so the step editor (LIVE-2936) edits them.

export const FOUNDER_FROM_NAME = 'Daniel Tyack'
export const FOUNDER_DAILY_CAP = 30

interface FounderStepSeed {
  stepOrder: number
  /** Hours after the PREVIOUS step (the drip runner's wait), from the copy's days after the first email. */
  delayHours: number
  subject: string
  body: string
  replyInThread: boolean
}

/**
 * The sequences as the rows the automation module stores. A step's `day` counts from the first email,
 * while a stored wait counts from the step before it, so day 0, 3, 7, 14 becomes 0, 72, 96 and 168 hours.
 * A follow-up's subject is blank in the copy (the runner answers in the first email's thread and reuses its
 * subject), but a stored step needs one to stay editable, so it carries the first email's subject. Pure.
 */
export function founderSequenceSeeds(): { key: FounderSequenceKey; name: string; steps: FounderStepSeed[] }[] {
  return (Object.keys(FOUNDER_SEQUENCES) as FounderSequenceKey[]).map((key) => {
    const { name, steps } = FOUNDER_SEQUENCES[key]
    const firstSubject = steps[0]?.subject ?? ''
    return {
      key,
      name,
      steps: steps.map((s, i) => ({
        stepOrder: i + 1,
        delayHours: Math.max(0, s.day - (i > 0 ? steps[i - 1].day : 0)) * 24,
        subject: s.subject.trim() || firstSubject,
        body: s.body,
        replyInThread: s.replyInThread,
      })),
    }
  })
}

// ── WALKTHROUGH FOLLOW-UPS (LIVE-2938) ──────────────────────────────────────────────────────────────
// Two short notes to someone who booked the walkthrough, sent by lib/crm/walkthrough-followups.ts behind
// WALKTHROUGH_FOLLOWUPS_ENABLED. Each goes at most once per booking.
//   nudge:  they picked a time but never pressed the confirm link; 20 minutes after the hold, while the
//           30-minute hold (GUEST_HOLD_MINUTES) is still open, so the confirm link still works.
//   missed: the host marked the walkthrough a no-show; the same day, with a link to pick another time.

export type WalkthroughFollowupKind = 'nudge' | 'missed'

/** How long after a hold the nudge goes out. */
export const WALKTHROUGH_NUDGE_DELAY_MS = 20 * 60 * 1000
/** A missed note that could not go out within this long of the walkthrough's start is dropped, never late. */
const WALKTHROUGH_MISSED_STALE_MS = 20 * 60 * 60 * 1000

function greetingName(name: string | null | undefined): string {
  const s = (name ?? '').replace(/\s+/g, ' ').trim()
  if (!s || s.includes('@')) return 'there'
  return s.split(' ')[0].slice(0, 40)
}

/** The note's subject and body. `rebookUrl` is the walkthrough booking link. Pure. */
export function walkthroughFollowupEmail(
  kind: WalkthroughFollowupKind,
  input: { name: string | null | undefined; rebookUrl: string },
): { subject: string; body: string } {
  const hi = `Hey ${greetingName(input.name)},`
  if (kind === 'nudge') {
    return {
      subject: 'your walkthrough time',
      body: [
        hi,
        '',
        'Looks like you picked a time. Tap the link in the confirm email to lock it in.',
        '',
        `Or if another time works better, grab one here: ${input.rebookUrl}`,
        '',
        SIGN_OFF,
      ].join('\n'),
    }
  }
  return {
    subject: 'sorry we missed each other',
    body: [
      hi,
      '',
      'Looks like we missed each other for the walkthrough today. No worries at all, things come up.',
      '',
      `If you still want to take a look, grab another time here: ${input.rebookUrl}`,
      '',
      SIGN_OFF,
    ].join('\n'),
  }
}

export interface WalkthroughBookingFacts {
  id: string
  status: string
  startsAt: string
  endsAt: string
  createdAt?: string | null
  guestConfirmedAt?: string | null
}

/**
 * Should the nudge go now? Null means send. Skips a hold that was confirmed, whose time has already come,
 * or whose person has since picked again (another walkthrough booking of theirs made after this one, or one
 * confirmed and still ahead). Total.
 */
export function walkthroughNudgeSkip(input: {
  hold: WalkthroughBookingFacts
  others: WalkthroughBookingFacts[]
  now?: number
}): 'confirmed' | 'slot_passed' | 'picked_again' | null {
  const now = input.now ?? Date.now()
  const { hold } = input
  if (hold.status === 'confirmed' || hold.guestConfirmedAt) return 'confirmed'
  const start = Date.parse(hold.startsAt)
  if (!Number.isFinite(start) || start <= now) return 'slot_passed'
  const heldAt = Date.parse(hold.createdAt ?? '')
  const again = input.others.some((b) => {
    if (b.id === hold.id) return false
    if (b.status === 'confirmed' && Date.parse(b.endsAt) > now) return true
    const made = Date.parse(b.createdAt ?? '')
    return Number.isFinite(made) && Number.isFinite(heldAt) && made > heldAt && b.status !== 'cancelled'
  })
  return again ? 'picked_again' : null
}

/** Should the missed note go now? Null means send. Only a confirmed walkthrough that is over and started
 *  less than WALKTHROUGH_MISSED_STALE_MS ago (the same day, never a day late). Total. */
export function walkthroughMissedSkip(input: {
  booking: WalkthroughBookingFacts
  now?: number
}): 'not_confirmed' | 'not_over' | 'stale' | null {
  const now = input.now ?? Date.now()
  if (input.booking.status !== 'confirmed') return 'not_confirmed'
  const start = Date.parse(input.booking.startsAt)
  const end = Date.parse(input.booking.endsAt)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end > now) return 'not_over'
  if (now - start > WALKTHROUGH_MISSED_STALE_MS) return 'stale'
  return null
}

/** The once-only marker on a contact's `meta` (key walkthrough_followups), one entry per kind and booking. */
export function walkthroughFollowupKey(kind: WalkthroughFollowupKind, bookingId: string): string {
  return `${kind}:${bookingId}`
}

export function walkthroughFollowupSent(meta: unknown, key: string): boolean {
  const m = meta && typeof meta === 'object' ? (meta as Record<string, unknown>).walkthrough_followups : null
  return !!m && typeof m === 'object' && typeof (m as Record<string, unknown>)[key] === 'string'
}

/** The contact's meta with this send stamped, every other key kept. Pure. */
export function withWalkthroughFollowupSent(meta: unknown, key: string, at: string): Record<string, unknown> {
  const base = meta && typeof meta === 'object' && !Array.isArray(meta) ? (meta as Record<string, unknown>) : {}
  const prev =
    base.walkthrough_followups && typeof base.walkthrough_followups === 'object'
      ? (base.walkthrough_followups as Record<string, unknown>)
      : {}
  return { ...base, walkthrough_followups: { ...prev, [key]: at } }
}
