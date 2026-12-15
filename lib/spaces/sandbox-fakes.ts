// THE SANDBOX FAKES (LIVE-3783). What a teammate's practice Space is seeded with: made-up people on the reserved
// example.test domain (RFC 6761: it can never be a real inbox, and the email check blocks it, LIVE-3782)
// and sample words for each seeded thing. Pure data and one pure clock helper, so a test can read every line.
//
// Counts and shapes follow the onboarding tasks that use them (lib/team/onboarding/tasks.ts): 10 contacts (C14
// asks the teammate to reach 13 by adding 3), one sample event and one weekly series (B5, B6, C5 asks them to
// add a capacity), a draft Circle (B7, C8), a one-lesson Journey (B8 finishes it; C10 asks for 3 lessons), a
// post with a pending report (L1.8 resolves it; B21 files their own), a support ticket (L7.1), a conversation
// with one inbound message (L3.5), and an open Deal (L3.2).

interface SandboxFakeContact {
  name: string
  email: string
}

export const SANDBOX_FAKE_CONTACTS: readonly SandboxFakeContact[] = [
  { name: 'Maya Lindqvist', email: 'maya.lindqvist@example.test' },
  { name: 'Jordan Okafor', email: 'jordan.okafor@example.test' },
  { name: 'Priya Raman', email: 'priya.raman@example.test' },
  { name: 'Sam Whitlock', email: 'sam.whitlock@example.test' },
  { name: 'Lena Castillo', email: 'lena.castillo@example.test' },
  { name: 'Theo Nakamura', email: 'theo.nakamura@example.test' },
  { name: 'Ruth Abernathy', email: 'ruth.abernathy@example.test' },
  { name: 'Diego Morales', email: 'diego.morales@example.test' },
  { name: 'Hana Sato', email: 'hana.sato@example.test' },
  { name: 'Owen Fairbanks', email: 'owen.fairbanks@example.test' },
]

/** The words on each seeded thing. Plain, and every one says it is practice. */
export const SANDBOX_SAMPLES = {
  event: { title: 'Sample Sound Bath', description: 'A practice event in your sandbox. RSVP, check in with the door code, and try the follow-up.' },
  series: { title: 'Sample Tuesday Circle Night', description: 'A practice weekly series. Change a date, skip a week, or add a capacity.', rule: 'FREQ=WEEKLY;BYDAY=TU' },
  circle: { name: 'Sandbox Circle' },
  journey: { title: 'Sample Journey: Five Quiet Minutes', lesson: 'Sit somewhere comfortable. Breathe out longer than you breathe in, five times. Notice one sound. That is the whole lesson.' },
  post: 'This is a practice post in your sandbox Circle. It has a pending report on it so you can try the moderation queue.',
  ticket: { subject: '[Sandbox] How do I move my event to a new time?', body: 'Practice ticket for your sandbox. Answer it the way you would answer a real member, then resolve it.' },
  conversation: { subject: 'Question about Tuesday nights', body: 'Hi! Is the Tuesday circle night okay for a first timer? Do I need to bring anything? (A practice message in your sandbox.)' },
  deal: { title: 'Sample Deal: Riverside Yoga partnership' },
} as const

const DAY_MS = 86_400_000

/** When the seeded events start: the sample event a week out at 6pm Pacific (02:00Z next day), the series the
 *  first Tuesday after that at 7pm Pacific. Both last 90 minutes. PURE. */
export function sandboxEventTimes(now: Date): { event: { startsAt: string; endsAt: string }; series: { startsAt: string; endsAt: string } } {
  const base = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 8, 2, 0, 0))
  const tuesday = new Date(base.getTime())
  // 03:00Z on a Wednesday is 7pm Tuesday Pacific (standard time); step to the next such day.
  tuesday.setUTCHours(3)
  while (tuesday.getUTCDay() !== 3) tuesday.setTime(tuesday.getTime() + DAY_MS)
  const span = (start: Date) => ({ startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 90 * 60_000).toISOString() })
  return { event: span(base), series: span(tuesday) }
}
