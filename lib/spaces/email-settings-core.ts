// EMAIL SETTINGS, PURE HALF (EMAIL-155, plan 3.6, screens D9 / D9a / D9b / P11). The words the Settings view
// says about what is always true for a Space's email and about turning it off. No I/O, so the wording is
// tested on its own. Nothing here changes a rule: each line names a guard that already runs on every send.

/** The safety rules every Space's email keeps. Facts, not settings: none of them can be turned off here. */
export const EMAIL_SAFETY_RULES: readonly { title: string; detail: string }[] = [
  { title: 'Always left out', detail: 'Anyone who unsubscribed, bounced, marked you as spam, or is on the do not contact list.' },
  { title: 'Every email can be left', detail: 'Each one carries your Space address and a one tap unsubscribe.' },
  { title: 'The email check', detail: 'Sequence and Autopilot emails it flags, like a changed price or a claim that needs a second look, wait for you.' },
  { title: 'Quiet hours, 8 PM to 7 AM', detail: 'Autopilot never sends on its own overnight.' },
]

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** The question turning email off asks first (D9b). Pure. */
export function turnOffQuestion(scheduled: number, sequences: number): string {
  const parts: string[] = []
  if (scheduled > 0) parts.push(plural(scheduled, 'scheduled email', 'scheduled emails'))
  if (sequences > 0) parts.push(plural(sequences, 'sequence', 'sequences'))
  const stops = parts.length ? `${parts.join(' and ')} stop now. ` : 'Nothing new goes out. '
  return `Turn email off for this Space? ${stops}Nobody loses their place, and you can turn it back on any time.`
}

/** The line shown while email is off (D9a). Pure. */
export function emailOffLine(sequences: number): string {
  if (sequences <= 0) return 'Nothing goes out. People keep their place.'
  return `Nothing goes out, and ${plural(sequences, 'sequence is', 'sequences are')} waiting where they are. People keep their place.`
}

/** The button and link colors Settings offers (EMAIL-198, canvas D9 Look), after the Space's own brand. These are
 *  the Frequency Design System's ink and three accents, stored as email hex because an email needs a real color. */
export const EMAIL_BUTTON_SWATCHES: readonly { label: string; hex: string }[] = [
  { label: 'Ink', hex: '#1E1B18' }, // token-ok: email needs a real color; DS ink and accents
  { label: 'Aqua', hex: '#17788A' }, // token-ok: email needs a real color; DS ink and accents
  { label: 'Magenta', hex: '#B0287F' }, // token-ok: email needs a real color; DS ink and accents
  { label: 'Sun', hex: '#9A6200' }, // token-ok: email needs a real color; DS ink and accents
]

const PRIMARY_KEYS = ['primary', 'primaryStrong', 'primaryBg', 'onPrimary'] as const

/** The saved style with the button color changed: the four primary slots from one accent, or none of them (the
 *  brand's own) when `accent` is null. Other saved colors stay. Pure. */
export function styleWithButtonColor(
  current: Partial<Record<string, string>>,
  fromAccent: Partial<Record<string, string>> | null,
): Partial<Record<string, string>> {
  const next: Partial<Record<string, string>> = { ...current }
  for (const k of PRIMARY_KEYS) delete next[k]
  if (fromAccent) for (const k of PRIMARY_KEYS) if (fromAccent[k]) next[k] = fromAccent[k]
  return next
}

/** The warm-up's length in weeks: the ramp's steps (5, 10, 20, then 30 a day from week 4). */
const WARMUP_WEEKS = 4

/** "Warming up, week 2 of 4. Up to 25 a day" / the paused reason (EMAIL-198, D9 Sending inboxes). Pure. */
export function inboxLine(i: { state: 'active' | 'paused' | 'not_started'; warmupDay: number; capToday: number; why: string | null }): string {
  if (i.state !== 'active') return i.why ?? (i.state === 'paused' ? 'Paused.' : 'Not started yet.')
  const cap = `Up to ${i.capToday.toLocaleString('en-US')} a day`
  // EMAIL-223 (D9 "Warming up, week 3 of 5"): the ramp climbs by the week, so the line counts weeks.
  const week = i.warmupDay >= 1 ? Math.floor((i.warmupDay - 1) / 7) + 1 : 0
  return week >= 1 && week <= WARMUP_WEEKS ? `Warming up, week ${week} of ${WARMUP_WEEKS}. ${cap}` : cap
}
