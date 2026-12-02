// FOUNDER OUTREACH COPY (LIVE-2932): the one source for the words Daniel's first touches and follow-ups say.
// Vera's first-touch Deal draft and the Frequency Space's personal sequences (LIVE-2930) both read these, so a
// change here changes every place a creator hears from us. Owner direction 2026-12-02: "keep it as relaxed and
// human as possible". Rules the copy keeps:
//   - from a local, about something we actually saw; one question; the first email has no booking link
//     (owner ruling 2026-12-02: the walkthrough link comes in a follow-up or after a yes). A listed event's
//     first email keeps its claim link, because the listing is theirs.
//   - short, plain, no pitch words, no em dashes (CONTENT-VOICE), never "re:" on a first email.
//   - NO MONEY WORDS (owner ruling 2026-12-02): no free, prices, trials or deadlines. Listing is always free
//     anyway; the pitch is just "hey neighbor, come check out the beta".
//   - the postal line and the friendly way out are added at send time (lib/spaces/drip-personal.ts), not here.
// Merge fields use {{double_braces}}: first_name, personal_line, event_name, claim_link, call_link. A line whose
// field is empty is dropped at send time, never sent with a bare token.

/** How we found the person, which picks the sequence. */
type FounderSequenceKey = 'listed_event' | 'come_host' | 'met' | 'venue'

interface FounderStep {
  /** Days after the first email. */
  day: number
  subject: string
  body: string
  /** Sent as a reply in the first email's thread. */
  replyInThread: boolean
}

const SIGN_OFF = 'Daniel'

const followUps = (thing: 'listing' | 'page' | 'calendar'): FounderStep[] => [
  {
    day: 3,
    subject: '',
    replyInThread: true,
    body: [
      'Just floating this back up in case it got buried.',
      '',
      `If a hand would help, grab any 10 minutes here and we'll set up your ${thing} together: {{call_link}}`,
      '',
      SIGN_OFF,
    ].join('\n'),
  },
  {
    day: 7,
    subject: '',
    replyInThread: true,
    body: [
      "One more thought. This winter we're picking 10 local businesses to work with closely. We help set everything up, and we share how it goes.",
      '',
      "I think you'd be a great fit. Interested?",
      '',
      SIGN_OFF,
    ].join('\n'),
  },
  {
    day: 14,
    subject: '',
    replyInThread: true,
    body: [
      "I'll leave it here so I'm not cluttering your inbox. If a local home for what you run ever sounds useful, just reply.",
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
          'Hi {{first_name}},',
          '',
          "Local here in North County. I saw your {{event_name}} and added it to Frequency, a community calendar I'm building for people who run things around here.",
          '',
          "The listing's yours if you want it. Claiming it lets you fix the details and take RSVPs: {{claim_link}}",
          '',
          "We're in beta and I'd love for you to come check it out. Want a hand setting it up?",
          '',
          SIGN_OFF,
        ].join('\n'),
      },
      ...followUps('listing'),
    ],
  },
  come_host: {
    name: 'Founder outreach: come host here',
    steps: [
      {
        day: 0,
        subject: 'quick question, {{first_name}}',
        replyInThread: false,
        body: [
          'Hi {{first_name}},',
          '',
          'Neighbor in North County here. {{personal_line}}',
          '',
          "I'm building Frequency, a local home where teachers and organizers list events, take bookings and keep their people in one place. We're in beta now, and I'd love for you to come check it out.",
          '',
          'Would a 10-minute walkthrough be useful? No pressure either way.',
          '',
          SIGN_OFF,
        ].join('\n'),
      },
      ...followUps('page'),
    ],
  },
  met: {
    name: 'Founder outreach: good to meet you',
    steps: [
      {
        day: 0,
        subject: 'good to meet you, {{first_name}}',
        replyInThread: false,
        body: [
          'Hi {{first_name}},',
          '',
          'Good to meet you, and thanks for the card. {{personal_line}}',
          '',
          "Quick reminder of what I'm building: Frequency, a local home for creators and hosts to run events, bookings and their people in one place. We're in beta now, and I'd love for you to come check it out.",
          '',
          'Want a quick 10-minute walkthrough sometime?',
          '',
          SIGN_OFF,
        ].join('\n'),
      },
      ...followUps('page'),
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
          'Hi {{first_name}},',
          '',
          'Neighbor in North County here. {{personal_line}}',
          '',
          "I'm building Frequency, a local calendar for the gatherings that happen around here, and a lot of them happen in places like yours. We're in beta now, and I'd love for you to come check it out.",
          '',
          'Would a 10-minute walkthrough be useful? No pressure either way.',
          '',
          SIGN_OFF,
        ].join('\n'),
      },
      ...followUps('calendar'),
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
 * Which sequence a Deal gets: a found event we listed, someone met, a place that hosts, or an organizer we
 * found online. Pass the Deal's title and notes when you have them, so a venue gets the venue note.
 */
export function founderSequenceForSource(
  source: string | null | undefined,
  deal: { title?: string | null; notes?: string | null } = {},
): FounderSequenceKey {
  const s = (source ?? '').toLowerCase()
  if (s.includes('found_event') || s.includes('event_claim') || s === 'claim') return 'listed_event'
  if (s.includes('business_card') || s.includes('referral') || s.includes('owner_added') || s.includes('contact_form')) return 'met'
  if (looksLikeVenue(deal.title ?? '', deal.notes ?? '')) return 'venue'
  return 'come_host'
}
