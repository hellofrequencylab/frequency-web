// THE ONE CONDITION STEP (EMAIL-167, plan 4.5, screens D6 / P7: "If they RSVP to anything. Yes: skip to Email N.
// No: keep going"). A condition step sends nothing. The runner asks one question, did this person RSVP going to an
// event this Space hosts since they joined the sequence, then moves them on. FAIL-SAFE: an unreadable answer is
// "no", so the person keeps going exactly as a sequence without the check would; the stop rules (reply, booking,
// claim, opt-out) still apply to every step.

interface StepLike {
  step_order: number
  skip_to?: number | null
}

/** Where a condition sends the person: the first enabled step at or after skip_to (yes), or the next step (no).
 *  Null means the sequence is done for them (a yes with no skip_to, or nothing left). Pure. */
export function conditionTarget<T extends StepLike>(enabled: readonly T[], step: T, yes: boolean): T | null {
  if (yes) {
    if (!step.skip_to) return null
    const to = step.skip_to
    return enabled.find((s) => s.step_order > step.step_order && s.step_order >= to) ?? null
  }
  return enabled.find((s) => s.step_order > step.step_order) ?? null
}
