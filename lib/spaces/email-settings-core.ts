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
