// THE OUTREACH TEMPLATES FOR A DEAL'S FIRST EMAIL (LIVE-2840, owner ask 2026-12-02: "meaningful templated
// emails, inviting them into Frequency to be a part of the collective and to be a part of the creator beta").
//
// One template per way we found the person, plus one follow-up. Each has ONE ask (book the 10-minute walkthrough) and one
// quiet second link (start free). Both the Draft email composer ("Start from") and Vera read these: Vera keeps
// the template's shape, ask and links, and swaps the [Add one line about them] marker for one true line from
// the deal's notes. PURE: no IO, so it is unit-tested. Beta name ruled 2026-12-02: "Creator Beta".

export const OUTREACH_BETA_NAME = 'Creator Beta'

/** Owner idea 2026-12-02: ten founding businesses get hands-on help in exchange for a case study. */
export const CASE_STUDY_LINE = "We're also choosing 10 founding businesses to work with closely this winter: hands-on setup help, in exchange for letting us share how it goes as a case study."


/** The line a person (or Vera) replaces with something true and specific about them. Send refuses while it stands. */
export const PERSONAL_LINE = '[Add one line about them]'

export type DealTemplateId = 'found_event' | 'local_group' | 'flowweb' | 'business_card' | 'follow_up'

export interface DealEmailTemplate {
  id: DealTemplateId
  /** What the composer's "Start from" list shows. */
  label: string
  /** crm_deals.source values this template is the first pick for. */
  sources: readonly string[]
  subject: string
  body: string
}

export const DEAL_EMAIL_TEMPLATES: readonly DealEmailTemplate[] = [
  {
    id: 'found_event',
    label: 'Event organizer we listed',
    sources: ['found_event', 'event_claim', 'claim'],
    subject: 'Your event is on the North County calendar',
    body: `Hi {first_name},

Running a gathering takes a lot of quiet work: the posts, the reminders, the payments, the group chat that never sleeps.

${PERSONAL_LINE}

I'm {sender_first} from Frequency, a community collective here in North County. We built it so creators can run all of that in one place and get found by people nearby. We already listed your event so locals can find it, and it's yours to claim whenever you like.

All of December is our ${OUTREACH_BETA_NAME}: everything you need to run your community is free to try through January 31. No card.

${CASE_STUDY_LINE}

Book a free 10-minute walkthrough and we'll set up your page together.
Pick a time: {call_link}

Rather look around first? Start free: {start_link}

{sender}
Frequency`,
  },
  {
    id: 'local_group',
    label: 'Local group organizer',
    sources: ['local_group', 'whatsapp', 'import', 'meetup'],
    subject: 'The group you hold together',
    body: `Hi {first_name},

Keeping a local group going by hand is real work. Chats, sign-ups, reminders, and always one more spreadsheet.

${PERSONAL_LINE}

I'm {sender_first} from Frequency, a community collective for North County creators and hosts. It gives your group one home: events, RSVPs, messages and payments together, next to neighbors looking for what you run.

December is our ${OUTREACH_BETA_NAME}. Everything you need to run your group is free to try through January 31.

${CASE_STUDY_LINE}

Book a free 10-minute walkthrough and we'll build your group's page together.
Pick a time: {call_link}

Or start on your own: {start_link}

{sender}
Frequency`,
  },
  {
    id: 'flowweb',
    label: 'Creator we found online',
    sources: ['flowweb'],
    subject: 'What you are building, {first_name}',
    body: `Hi {first_name},

Building something for your people usually means stitching five tools together and still shouting into the feed.

${PERSONAL_LINE}

I'm {sender_first} from Frequency, a community collective of creators, teachers and hosts, with the tools to run events, memberships and bookings in one place. I think what you do belongs in it.

This December we're opening the doors as our ${OUTREACH_BETA_NAME}: everything you need to run your community, free to try through January 31.

${CASE_STUDY_LINE}

Book a free 10-minute walkthrough and we'll show you around and set things up together.
Pick a time: {call_link}

Or poke around first: {start_link}

{sender}
Frequency`,
  },
  {
    id: 'business_card',
    label: 'Someone we met',
    sources: ['business_card', 'owner_added', 'referral', 'lead_contact_form'],
    subject: 'Good to meet you, {first_name}',
    body: `Hi {first_name},

Good to meet you, and thanks for the card.

${PERSONAL_LINE}

A quick reminder of what we're up to: Frequency is a community collective for North County creators and hosts. Events, bookings, memberships and your people in one place, with a local crowd looking for what you do.

December is our ${OUTREACH_BETA_NAME}, so everything you need to run your community is free to try through January 31.

${CASE_STUDY_LINE}

Book a free 10-minute walkthrough and we'll set up your page together.
Pick a time: {call_link}

Or start on your own: {start_link}

{sender}
Frequency`,
  },
  {
    id: 'follow_up',
    label: 'Follow-up, a few days later',
    sources: [],
    subject: 'Still up for a 10-minute walkthrough?',
    body: `Hi {first_name},

Floating this back up in case it got buried. The ${OUTREACH_BETA_NAME} runs through December, and it all stays free to try through January 31.

If a 10-minute walkthrough works, grab any time here: {call_link}

If now isn't the moment, no worries at all. Reply "later" and I'll check back in the new year.

{sender}`,
  },
]

const BY_ID = new Map(DEAL_EMAIL_TEMPLATES.map((t) => [t.id, t]))

export function dealTemplateById(id: string | null | undefined): DealEmailTemplate | null {
  return (id && BY_ID.get(id as DealTemplateId)) || null
}

/** The template a deal starts from: the follow-up once we have written to them, else by how we found them.
 *  An unknown source falls back to the business-card note, the plainest of the four. */
export function templateForDeal(source: string | null | undefined, stage: string | null | undefined): DealEmailTemplate {
  if (stage && /^contacted$/i.test(stage.trim())) return BY_ID.get('follow_up')!
  const key = (source ?? '').trim().toLowerCase()
  return DEAL_EMAIL_TEMPLATES.find((t) => t.sources.includes(key)) ?? BY_ID.get('business_card')!
}

export interface TemplateFill {
  name: string | null
  senderName: string
  callLink: string | null
  startLink: string | null
}

const firstWord = (s: string | null | undefined) => (s ?? '').trim().split(/\s+/)[0] ?? ''

/** Fill a template's merge fields. A missing first name reads "Hi there"; a missing link drops its whole line. */
export function fillDealTemplate(t: Pick<DealEmailTemplate, 'subject' | 'body'>, f: TemplateFill): { subject: string; body: string } {
  const first = firstWord(f.name)
  const sub = (s: string) =>
    s
      .replace(/Hi \{first_name\}/g, first ? `Hi ${first}` : 'Hi there')
      .replace(/, \{first_name\}/g, first ? `, ${first}` : '')
      .replace(/\{first_name\}/g, first)
      .replace(/\{sender_first\}/g, firstWord(f.senderName) || f.senderName)
      .replace(/\{sender\}/g, f.senderName)
  const lines = t.body.split('\n').filter((l) => !(l.includes('{call_link}') && !f.callLink) && !(l.includes('{start_link}') && !f.startLink))
  const body = sub(lines.join('\n'))
    .replace(/\{call_link\}/g, f.callLink ?? '')
    .replace(/\{start_link\}/g, f.startLink ?? '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return { subject: sub(t.subject).trim(), body }
}

/** True while the personal-line marker (or any unfilled merge field) is still in the words. */
export function hasUnfilledTemplate(text: string): boolean {
  return text.includes(PERSONAL_LINE) || /\{(first_name|sender_first|sender|call_link|start_link)\}/.test(text)
}

/** The outreach links, tagged so a booking or a new Space says it came from a Deal email. */
export function outreachLinks(appUrl: string, callPath: string, templateId: string): { callLink: string; startLink: string } {
  const utm = `utm_source=deal_email&utm_medium=founder_email&utm_campaign=creator-beta-dec&utm_content=${encodeURIComponent(templateId)}`
  const join = (p: string) => `${appUrl}${p}${p.includes('?') ? '&' : '?'}${utm}`
  return { callLink: join(callPath), startLink: join('/create-a-space') }
}
