// The operator lifecycle emails (LIVE-1141): what a new Space owner hears from Frequency on day 0 (the moment the Space opens), 1, 3 and 7. PURE, so the
// stock catalog and the tests render them with fixtures. One sequence, four short variants keyed by what the Space runs
// (its mode variant), because that is the one thing we know for certain; the six doors fold into those four. The Crew
// line is PLAN_STORY.crewSpace, stated once, on day 0. Account-adjacent guidance, so the standard footer and its
// unsubscribe control stay; the cron gates every send through the lifecycle send gate.
import { emailButton, emailShell, EMAIL_P, escapeHtml, type EmailPayload } from '@/lib/email'
import { palette } from '@/lib/theme/palette'
import { PLAN_STORY } from '@/lib/pricing/plan-story'
import type { NextBestStep } from '@/lib/launch/next-best-step'
import { WELCOME_OFFER } from '@/lib/offers/operator-offer'

export type OperatorDay = 0 | 1 | 3 | 7
/** Every day that has copy (the stock catalog renders them all). */
export const OPERATOR_DAYS: readonly OperatorDay[] = [0, 1, 3, 7]
/** The days that actually SEND (EMAIL-096, owner gameplan 2026-12-01: few emails, a person instead of a drip). A new
 *  Space owner gets the "You're live" note when they launch and ONE onboarding email on day 1, which carries the Crew
 *  line and the offer of a 15-minute call. Day 0, 3 and 7 stay as copy, unsent. */
export const OPERATOR_SEND_DAYS: readonly OperatorDay[] = [1]

/** The 15-minute creator call on Daniel's Space (service "Frequency creator call", 15 minutes, free). */
export const CREATOR_CALL_PATH = '/spaces/danieltyack/book?service=480bf0fe-4b07-4ab2-9644-5841c05ddfe4'
const CREATOR_CALL_LINE = 'Want a hand? Grab 15 minutes with Daniel, our founder, and we will set it up together.'
const CREATOR_CALL_CTA = 'Book 15 minutes'

export type OperatorFocus = 'packages' | 'membership' | 'ticketed' | 'donations' | 'venue' | 'network' | 'general'

/** What a Space runs, from its type and Focus. Anything unknown reads as general. */
export function operatorFocus(
  type: string | null | undefined,
  variant: string | null | undefined,
  /** The Space's kind (preferences.profileData.kind) and whether it has member Spaces; both optional. */
  extra: { kind?: string | null; hasChapters?: boolean } = {},
): OperatorFocus {
  if (extra.hasChapters) return 'network'
  if (extra.kind === 'venue') return 'venue'
  if (type === 'nonprofit') return 'donations'
  if (variant === 'packages' || variant === 'appointments' || variant === 'cohort' || variant === 'service') return 'packages'
  if (variant === 'membership') return 'membership'
  if (variant === 'ticketed') return 'ticketed'
  if (variant === 'donations' || variant === 'programs') return 'donations'
  return 'general'
}

type Step = { subject: string; lines: string[]; cta: string; path: 'public' | 'manage' }

const DAY_0: Record<OperatorFocus, Step> = {
  packages: {
    subject: 'Your Space is ready. Add your first offer.',
    lines: ['Start by drafting a single offer with a price. Before accepting paid bookings, check that your plan and payout setup allow them.'],
    cta: 'Add your first offer',
    path: 'manage',
  },
  membership: {
    subject: 'Your Space is ready. Set up your first membership.',
    lines: ['Start with one membership or class so the first person who finds you has something to join.'],
    cta: 'Set up a membership',
    path: 'manage',
  },
  ticketed: {
    subject: 'Your Space is ready. Add your first event.',
    lines: ['Add your next event with a date and a ticket, and people can start saying yes.'],
    cta: 'Add your first event',
    path: 'manage',
  },
  donations: {
    subject: 'Your Space is ready. Tell your story.',
    lines: ['Draft two or three sentences on what you do and who it helps. Before accepting donations, check that your plan and payout setup allow them.'],
    cta: 'Finish your page',
    path: 'manage',
  },
  venue: {
    subject: 'Your Space is ready. Show people the room.',
    lines: ['Add a photo of the space, its capacity and how to ask for a date, so a host can picture an event there.'],
    cta: 'Finish your venue page',
    path: 'manage',
  },
  network: {
    subject: 'Your Space is ready. Review your chapters.',
    lines: ['Add your first chapter and its lead, so the network has a home people can find by city.'],
    cta: 'Add a chapter',
    path: 'manage',
  },
  general: {
    subject: 'Your Space is ready. Here is the first step.',
    lines: ['Start by adding what you offer, with a date or a price, so the first visitor knows what to do.'],
    cta: 'Open your Space',
    path: 'manage',
  },
}

const DAY_1_STEP: Step = {
  subject: 'Make your page yours.',
  lines: ['Add a photo and a few plain sentences about your work. Say who you help and what someone can do next.'],
  cta: 'Finish your page',
  path: 'manage',
}
const DAY_1: Record<OperatorFocus, Step> = {
  packages: DAY_1_STEP,
  membership: DAY_1_STEP,
  ticketed: DAY_1_STEP,
  donations: DAY_1_STEP,
  venue: {
    subject: 'Make your venue easy to picture.',
    lines: ['Hosts choose a room they can see. Add two or three photos, the capacity, and the plain details: parking, hours, what is included.'],
    cta: 'Finish your venue page',
    path: 'manage',
  },
  network: {
    subject: 'Give each chapter a clear page.',
    lines: ['Each chapter needs a city, a lead and a line on what it does. Fill in the first one fully, then copy the pattern for the rest.'],
    cta: 'Open your chapters',
    path: 'manage',
  },
  general: DAY_1_STEP,
}

const DAY_3: Record<OperatorFocus, Step> = {
  packages: {
    subject: 'Three days in. Share your page once.',
    lines: ['Send your page link to someone who already knows your work. Invite them to take a look, book, or share it.'],
    cta: 'View your Space page',
    path: 'public',
  },
  membership: {
    subject: 'Three days in. Invite your regulars.',
    lines: ['Invite your regulars to look at your page. Share the next class or membership they can join.'],
    cta: 'View your Space page',
    path: 'public',
  },
  ticketed: {
    subject: 'Three days in. Tell people about your event.',
    lines: ['Share your event link where your people already are: one group chat, one email to your list, one post. Then check the guest list tomorrow.'],
    cta: 'See your page',
    path: 'public',
  },
  donations: {
    subject: 'Three days in. Ask one supporter.',
    lines: ['Send your page to one person who already cares about your work, with a plain note on what a gift does. Invite them to ask a question or share the page.'],
    cta: 'View your Space page',
    path: 'public',
  },
  venue: {
    subject: 'Three days in. Tell hosts you are open.',
    lines: ['Send your page to three people who run events: a teacher, a promoter, a group leader. Ask which dates they would want.'],
    cta: 'View your Space page',
    path: 'public',
  },
  network: {
    subject: 'Three days in. Invite a chapter lead.',
    lines: ['Pick one person in another city who already runs gatherings and send them your network page. Ask whether they would like to talk about starting a chapter.'],
    cta: 'View your Space page',
    path: 'public',
  },
  general: {
    subject: 'Three days in. Share your page once.',
    lines: ['Send your page link to five people who already know your work, and ask them to take one step on it.'],
    cta: 'View your Space page',
    path: 'public',
  },
}

const DAY_7: Record<OperatorFocus, Step> = {
  packages: {
    subject: 'A week in. See what happened.',
    lines: ['Open your Space and review your bookings. Check the offer details and the next available dates before you share it again.'],
    cta: 'Open your Space',
    path: 'manage',
  },
  membership: {
    subject: 'A week in. See who joined.',
    lines: ['Open your Space and review your members and class registrations. Share the next class with people who asked to hear from you.'],
    cta: 'Open your Space',
    path: 'manage',
  },
  ticketed: {
    subject: 'A week in. Check your guest list.',
    lines: ['Open your Space and look at your guest list. Message everyone who said yes with the time and place, and add a second date if the first one is filling.'],
    cta: 'Open your Space',
    path: 'manage',
  },
  donations: {
    subject: 'A week in. Thank your first supporters.',
    lines: ['Open your Space and look at who gave or signed up. Send a short personal thank you and share what their support helps you do.'],
    cta: 'Open your Space',
    path: 'manage',
  },
  venue: {
    subject: 'A week in. Check your requests.',
    lines: ['Open your Space and look at the date requests. Answer each one the same day, and offer a second date if the first is taken.'],
    cta: 'Open your Space',
    path: 'manage',
  },
  network: {
    subject: 'A week in. See your chapters.',
    lines: ['Open your Space and look at which chapters are set up and which have a lead. Message the ones that are stuck and ask what they need.'],
    cta: 'Open your Space',
    path: 'manage',
  },
  general: {
    subject: 'A week in. See what happened.',
    lines: ['Open your Space and review what you have published. Check the dates, prices, and next step before you share your link again.'],
    cta: 'Open your Space',
    path: 'manage',
  },
}

const STEPS: Record<OperatorDay, Record<OperatorFocus, Step>> = { 0: DAY_0, 1: DAY_1, 3: DAY_3, 7: DAY_7 }

/** The smart days: the subject and the pain-first opener for each. The rest of the email is the one next step from
 *  lib/launch/next-best-step.ts, so it names a thing the owner has not done yet. Day 0 stays fixed copy. */
const SMART: Partial<Record<OperatorDay, { subject: string; lead: string }>> = {
  1: { subject: 'One small thing left on your page.', lead: 'A page with a gap in it is easy to scroll past, and nobody tells you they did.' },
  3: { subject: 'Three days in. One thing is still open.', lead: 'Sharing your link is hard to do when you know the page is not quite ready for whoever clicks it.' },
  7: { subject: 'A week in. Here is your next thing.', lead: 'The first week is where plenty of people stall, and it is rarely the big stuff. It is the next small thing.' },
}

/** The one welcome-offer line a day 1, 3 or 7 email carries while the owner's clock is live. PURE. */
function welcomeOfferLine(endsLabel: string): string {
  return `Your welcome offer is still open: ${WELCOME_OFFER.line}, taken off at checkout. It closes ${endsLabel} Pacific.`
}

export function buildOperatorEmail(parts: {
  day: OperatorDay
  focus: OperatorFocus
  to: string
  greetingName: string | null
  spaceName: string
  spaceSlug: string
  baseUrl: string
  /** The Space's next undone step (lib/launch/next-best-step.ts). When given on day 1, 3 or 7 the email names it. Absent: the fixed copy for the focus. */
  next?: NextBestStep | null
  /** THE WELCOME OFFER (owner cards 2026-12-01, LIVE-2660): when the owner's 7-day clock is live, its end as they read
   *  it ("Feb 9, 2027, 2:14 PM"). The email adds one plain line with the date; it never adds a send. */
  welcomeEndsLabel?: string | null
}): EmailPayload {
  const smart = SMART[parts.day]
  const next = smart && parts.next && parts.next.href.startsWith('/') ? parts.next : null
  const step: Step =
    smart && next
      ? { subject: smart.subject, lines: [smart.lead, `Next up: ${next.label}.`, next.why], cta: next.label, path: 'manage' }
      : STEPS[parts.day][parts.focus]
  const greeting = parts.greetingName ? `Hi ${parts.greetingName},` : 'Hi,'
  // The Crew requirement is stated once, on the first email that sends (day 1 since EMAIL-096), from the one pricing line.
  const baseLines = parts.day <= OPERATOR_SEND_DAYS[0] ? [...step.lines, PLAN_STORY.crewSpace] : step.lines
  const lines = parts.day !== 0 && parts.welcomeEndsLabel ? [...baseLines, welcomeOfferLine(parts.welcomeEndsLabel)] : baseLines
  const callUrl = parts.day === OPERATOR_SEND_DAYS[0] ? `${parts.baseUrl.replace(/\/+$/, '')}${CREATOR_CALL_PATH}` : null
  const href = smart && next ? `${parts.baseUrl.replace(/\/+$/, '')}${next.href}` : step.path === 'manage' ? `${parts.baseUrl}/spaces/${parts.spaceSlug}/manage` : `${parts.baseUrl}/spaces/${parts.spaceSlug}`
  const why = `You are receiving this because you run ${parts.spaceName} on Frequency.`
  const html = emailShell(
    [
      `<p data-fq="fq-p" style="${EMAIL_P}color:${palette.text};">${escapeHtml(greeting)}</p>`,
      ...lines.map((p) => `<p data-fq="fq-p" style="${EMAIL_P}color:${palette.text};">${escapeHtml(p)}</p>`),
      emailButton(step.cta, href),
      callUrl
        ? `<p data-fq="fq-p" style="${EMAIL_P}color:${palette.text};">${escapeHtml(CREATOR_CALL_LINE)} <a href="${callUrl}" style="color:${palette.emailPrimaryStrong};font-weight:600;">${CREATOR_CALL_CTA}</a></p>`
        : '',
    ].join('\n'),
    { text: escapeHtml(why), unsubscribe: true },
    // The inbox preview is the lead line, not "Hi," (EMAIL-095).
    { preheader: lines[0] },
  )
  const callText = callUrl ? `${CREATOR_CALL_LINE} ${CREATOR_CALL_CTA}: ${callUrl}\n\n` : ''
  const text = `${greeting}\n\n${lines.join('\n\n')}\n\n${step.cta}: ${href}\n\n${callText}${why}\n`
  return { to: parts.to, subject: step.subject, html, text }
}
