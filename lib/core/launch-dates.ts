// THE LAUNCH CAMPAIGN DATES. One contract (LIVE-BETA-LAUNCH-CAMPAIGN, owner 2026-11-04; beta end moved by the
// owner 2026-11-11): the official launch is January 1, 2027, inside the beta, and the beta runs through
// January 31, 2027. Every beta label,
// the public opening date and the founder-badge window read these constants; nothing types the date.
//
// PURE (constants and string helpers) so it is safe in a server page, an email builder and a test.
// This module is COPY. Whether a feature gate bites is the `pricing_settings.beta_grace` row, and a
// member's personal paid offer clock (the 72-hour offer) is its own timer. Neither reads this file.
import { HOME_TZ } from '@/lib/time/home-zone'

/** The last day of the beta, as a calendar date. */
export const BETA_ENDS_ON = '2027-01-31'

/** The official launch day, as a calendar date. */
export const LAUNCH_ON = '2027-01-01'

/** The last day of the beta as members read it, no year (surrounding copy gives the year). */
export const BETA_ENDS_DAY_LABEL = 'January 31'

/** The last day of the beta with its year, for copy that stands alone (LIVE-2904): read, never typed. */
export const BETA_ENDS_FULL_LABEL = `${BETA_ENDS_DAY_LABEL}, ${BETA_ENDS_ON.slice(0, 4)}`

/** The launch day as members read it, no year. */
const LAUNCH_DAY_LABEL = 'January 1'

/** What a member who joins during the beta is called. Recognition is for taking part before launch;
 *  it is not a paid tier and it does not touch any personal paid clock. */
const FOUNDING_MEMBER_NAME = 'Founding Member'

/** One plain line that says who is a Founding Member and until when. */
const FOUNDING_MEMBER_LINE = `Join before ${LAUNCH_DAY_LABEL} and you are a ${FOUNDING_MEMBER_NAME}. Beta runs through ${BETA_ENDS_DAY_LABEL}.`

/** The one-line recognition copy, for the offer and welcome surfaces to read. */
export const FOUNDING_MEMBER_COPY = { name: FOUNDING_MEMBER_NAME, line: FOUNDING_MEMBER_LINE, endsOn: BETA_ENDS_ON } as const

/** THE THREE BETA PHASES (owner 2026-11-11). A phase only closes INTAKE for that group: sign-ups for the Early
 *  Beta stop on its date, then the Creator Beta, then the Public Beta. Everything stays free for everyone through
 *  the last day (BETA_ENDS_ON). One list, so the clock, the tags, the emails and the copy read the same dates.
 *  The December phase is named the Creator Beta (owner 2026-12-02, LIVE-2841); its id stays 'hosts' and its tag beta_hosts. */
export const BETA_PHASES = [
  { id: 'early', name: 'Early Beta', endsOn: '2026-11-30', endsLabel: 'November 30', focus: 'the first people in' },
  { id: 'hosts', name: 'Creator Beta', endsOn: '2026-12-31', endsLabel: 'December 31', focus: 'hosts' },
  { id: 'public', name: 'Public Beta', endsOn: BETA_ENDS_ON, endsLabel: BETA_ENDS_DAY_LABEL, focus: 'everyone' },
] as const

/** The phase open for sign-ups on a calendar date (YYYY-MM-DD), or null once the beta is over. */
export function betaPhaseOn(day: string) {
  return BETA_PHASES.find((p) => day <= p.endsOn) ?? null
}

/** The Pacific calendar date (YYYY-MM-DD) of an instant: the beta phases are Pacific days. PURE. */
export function pacificDay(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: HOME_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
}

/** Is the beta over at `at` (the day after BETA_ENDS_ON, Pacific)? COPY ONLY (LIVE-2904): it picks the
 *  sentence a surface says about opening a new Space. Whether a gate bites is the beta_grace row. PURE. */
export function betaOverAt(at: Date): boolean {
  return pacificDay(at) > BETA_ENDS_ON
}

/** THE CREATOR BETA TAG (owner 2026-12-01, beta launch audit card "Real but light"). A Space opened while the
 *  Creator Beta is the open phase marks its owner with this member tag, so the December hosts stay one segment. */
export const HOSTS_BETA_TAG = 'beta_hosts'

/** Does a Space opened at `at` count for the Creator Beta? PURE. */
export function opensInHostsBeta(at: Date): boolean {
  return betaPhaseOn(pacificDay(at))?.id === 'hosts'
}

/** What a new self-serve Space costs to open, in a few words (owner 2026-12-02, LIVE-2754): free while the beta
 *  is open (through the end of BETA_ENDS_ON, Pacific), and it comes with Crew after that. Read, never typed, so
 *  no surface promises a Crew requirement before it exists or a free Space after it ends. PURE. */
export function newSpacePlanLine(at: Date = new Date()): string {
  return pacificDay(at) <= BETA_ENDS_ON ? 'Free during the beta' : 'Comes with Crew'
}

/** What posting an event or a series costs (owner 2026-12-10): always free, beta or not. A host only needs Business
 *  to sell tickets. Events never cost anything, so this never reads the beta clock. */
export const POST_EVENT_COST = 'Always free to post'

/** The open-a-Space line for a call to action (owner 2026-12-02, LIVE-2903): joining is free, a Space comes
 *  with Crew at a price you pick, and a Space opened by BETA_ENDS_DAY_LABEL stays free (existing free Spaces
 *  stay free after the beta, owner ruling 2026-12-02). Call it when the page renders, never at module load. One
 *  sentence so every door, studio and page says the same thing and moves on the same day. PURE. */
export function openSpaceLine(at: Date = new Date()): string {
  return pacificDay(at) <= BETA_ENDS_ON
    ? `Open a Space with Crew, pay what you want. Open it by ${BETA_ENDS_DAY_LABEL} and it stays free.`
    : 'Open a Space with Crew, pay what you want.'
}
