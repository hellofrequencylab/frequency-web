// THE FIRST EMAIL ON A DEAL, IN THE FOUNDER'S OWN VOICE (LIVE-2840, rewritten for LIVE-2980 after the owner
// read a Vera draft on 2026-12-02: "terrible for a first touch. This is supposed to feel like the Founder
// reaching out to neighbors ... keep it as relaxed and human as possible").
//
// The copy follows lib/crm/outreach-voice.ts, drawn from Daniel's own sends: a neighbor in
// North County, one true line about how we came across them, "come check out the beta", one question, signed the
// way Daniel signs. No money talk at all (owner 2026-12-02: "listing is ALWAYS free ... don't mention any money stuff"). Email 1 has no
// booking link and no tracking. Its one link is the way in: the listed event's claim link, or for everyone else the
// 12-minute launch (owner 2026-12-02: "a little call to action that takes them into the funnel ... host their events /
// create a space"). The template is picked by what KIND of lead this is (an event we listed, someone who hosts, a place
// that hosts, someone we met), so a coffee shop is never called a creator. PURE: no IO, so it is unit-tested.

// The name the beta goes by in a first note (owner 2026-12-02: "come check out the beta"). Never "Creator Beta" to a
// stranger: a coffee shop is not a creator.
const OUTREACH_BETA_NAME = 'beta'

/** The line a person (or Vera) replaces with one true, specific sentence about them. Send refuses while it stands. */
export const PERSONAL_LINE = '[Add one line about them]'

type DealTemplateId = 'found_event' | 'come_host' | 'venue' | 'business_card' | 'follow_up'

export interface DealEmailTemplate {
  id: DealTemplateId
  /** What the composer's "Start from" list shows. */
  label: string
  /** What Vera is told about this kind of lead, so she knows who she is writing to. */
  who: string
  /** True for email 1: no booking link, no tracking, one question, under 90 words. */
  firstTouch: boolean
  subject: string
  body: string
}

export const DEAL_EMAIL_TEMPLATES: readonly DealEmailTemplate[] = [
  {
    id: 'found_event',
    label: 'An event we listed',
    who: 'Someone who runs a gathering we came across and listed on Frequency without asking them first. They have not taken it over yet. We have never written to them. Open with them and their gathering, then say plainly that we listed it, ask if that is okay, and give the link where they can keep it up or take it down.',
    firstTouch: true,
    subject: 'your {thing}',
    body: `Hey {first_name}, ${PERSONAL_LINE}

I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and I listed your {thing} on it with a link back to your page.

Is that okay? Here's exactly what it shows, and you can take it down in one tap: {claim_link}

{sign_off}`,
  },
  {
    id: 'come_host',
    label: 'Someone who hosts around here',
    who: 'A teacher, coach, healer, artist or organizer who hosts gatherings around North County. We came across them online. We have never written to them.',
    firstTouch: true,
    subject: 'your {thing}',
    body: `Hey {first_name}, ${PERSONAL_LINE}

I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and the ${OUTREACH_BETA_NAME} is open now. I'd love for you to come check it out.

Want to get your events up? It takes about 12 minutes: {start_link}

{sign_off}`,
  },
  {
    id: 'venue',
    label: 'A place that hosts the community',
    who: 'A local business or venue (a cafe, shop, studio, farm or hall) where gatherings happen. Not a creator. We came across them online. We have never written to them.',
    firstTouch: true,
    subject: 'hello from a neighbor',
    body: `Hey {first_name}, ${PERSONAL_LINE}

I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and the ${OUTREACH_BETA_NAME} is open now. I'd love for you to come check it out.

Want to put up what you host? It takes about 12 minutes: {start_link}

{sign_off}`,
  },
  {
    id: 'business_card',
    label: 'Someone we met',
    who: 'Someone Daniel met in person or was introduced to. They know who he is.',
    firstTouch: true,
    subject: 'good meeting you',
    body: `Hey {first_name}, good meeting you! ${PERSONAL_LINE}

I'm building Frequency here in North County, the ${OUTREACH_BETA_NAME} is open now, and I'd love for you to come check it out. If you want to get your events up, it takes about 12 minutes: {start_link}

Want to grab a coffee sometime and shoot some ideas around?

{sign_off}`,
  },
  {
    id: 'follow_up',
    label: 'Follow-up, a few days later',
    who: 'Someone we already wrote to once, a few days ago, who has not replied.',
    firstTouch: false,
    subject: 'your {thing}',
    body: `Hey {first_name}, just floating this back up in case it got buried.

If you'd like, I'm happy to show you around the beta in 15 minutes. Grab any time that suits you: {call_link}

{sign_off}`,
  },
]

const BY_ID = new Map(DEAL_EMAIL_TEMPLATES.map((t) => [t.id, t]))

export function dealTemplateById(id: string | null | undefined): DealEmailTemplate | null {
  return (id && BY_ID.get(id as DealTemplateId)) || null
}

const LISTED = ['found_event', 'event_claim', 'claim']
const MET = ['business_card', 'owner_added', 'referral', 'lead_contact_form', 'contact_form']
// A place, not a person who teaches: the FlowWeb hunt says so, or the business is plainly a venue.
const VENUE_HUNT = /hunt:\s*(businesses that host|venues)/i
const VENUE_WORD = /\b(coffee|cafe|café|espresso|brewery|brewing|taproom|winery|wine bar|bar|pub|restaurant|bakery|bookstore|book shop|shop|boutique|market|gallery|farm|ranch|hotel|venue|hall|kitchen)\b/i

/** The template a deal starts from: the follow-up once we have written to them, else by what kind of lead this is.
 *  An unknown source that is not a venue is someone who hosts. */
export function templateForDeal(
  source: string | null | undefined,
  stage: string | null | undefined,
  lead?: { title?: string | null; notes?: string | null },
): DealEmailTemplate {
  if (stage && /^contacted$/i.test(stage.trim())) return BY_ID.get('follow_up')!
  const key = (source ?? '').trim().toLowerCase()
  if (LISTED.includes(key)) return BY_ID.get('found_event')!
  if (MET.includes(key)) return BY_ID.get('business_card')!
  const org = /^Organization:\s*(.+)$/im.exec(lead?.notes ?? '')?.[1] ?? ''
  if (VENUE_HUNT.test(lead?.notes ?? '') || VENUE_WORD.test(`${lead?.title ?? ''} ${org}`)) return BY_ID.get('venue')!
  return BY_ID.get('come_host')!
}

// Words that name a group, not a person: "San Diego Watercolor Society" reads "Hey there", never "Hey San".
const ORG_WORD = /\b(society|college|university|school|group|team|collective|club|studio|studios|center|centre|church|foundation|association|company|co\.?|llc|inc|coffee|cafe|café|farm|gallery|shop|community|network|lab|labs|collab|project|organizer|unknown)\b/i

/** The first name to greet: the person in brackets ("Baba Coffee (Robert Pastor)" is Robert), else the first word
 *  of a name that reads as a person's, else null ("Hey there"). */
export function greetingName(name: string | null | undefined): string | null {
  const s = (name ?? '').trim()
  if (!s) return null
  const inParens = /\(([^)]+)\)/.exec(s)?.[1]?.trim()
  const person = inParens && !ORG_WORD.test(inParens) ? inParens : s.replace(/\([^)]*\)/g, '').trim()
  if (!person || ORG_WORD.test(person) || /[:?!@]/.test(person)) return null
  const first = person.split(/\s+/)[0]
  return /^[A-Za-zÀ-ÿ'’-]{2,}$/.test(first) ? first : null
}

/** Daniel signs the way he really does ("Daniel Tyack", then "Founder"; owner 2026-12-02); anyone else signs with their own
 *  first name and Frequency. */
export function signOffFor(senderName: string): string {
  const first = senderName.trim().split(/\s+/)[0] || senderName.trim()
  return /^daniel$/i.test(first) ? 'Daniel Tyack\nFounder' : `${first}\nFrequency`
}

interface TemplateFill {
  name: string | null
  senderName: string
  /** What the subject calls their thing ("Friday breathwork"), else a plain fallback. */
  thing?: string | null
  /** The event's claim link from the notes; only the listed-event note uses it. */
  claimLink?: string | null
  /** The booking link; only the follow-up uses it. */
  callLink?: string | null
  /** Where a first note sends them to start hosting (owner 2026-12-02: "a little call to action that takes them into
   *  the funnel"): the 12-minute launch, plain, no tracking. */
  startLink?: string | null
}

/** Fill a template's merge fields. A missing first name reads "Hey there"; a missing link drops its sentence. */
export function fillDealTemplate(t: Pick<DealEmailTemplate, 'subject' | 'body'>, f: TemplateFill): { subject: string; body: string } {
  const first = greetingName(f.name)
  const sub = (s: string) =>
    s
      .replace(/Hey \{first_name\}/g, first ? `Hey ${first}` : 'Hey there')
      .replace(/\{first_name\}/g, first ?? '')
      .replace(/\{thing\}/g, (f.thing ?? '').trim() || 'events')
      .replace(/\{sign_off\}/g, signOffFor(f.senderName))
  const body = sub(t.body)
    .replace(/: \{claim_link\}/, f.claimLink ? `: ${f.claimLink}` : '.')
    .replace(/: \{call_link\}/, f.callLink ? `: ${f.callLink}` : '.')
    .replace(/: \{start_link\}/, f.startLink ? `: ${f.startLink}` : '.')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return { subject: sub(t.subject).trim(), body }
}

/** True while the personal-line marker (or any unfilled merge field) is still in the words. */
export function hasUnfilledTemplate(text: string): boolean {
  return text.includes(PERSONAL_LINE) || /\{(first_name|thing|sign_off|claim_link|call_link|start_link)\}/.test(text)
}

const CLAIM_RE = /https:\/\/(?:www\.)?frequencylocal\.com\/events\/claim\/[A-Za-z0-9_-]+/

/** The first event claim link written in a deal's notes (found-event organizer research writes one per series). */
export function claimLinkInNotes(notes: string | null | undefined): string | null {
  return CLAIM_RE.exec(notes ?? '')?.[0] ?? null
}
