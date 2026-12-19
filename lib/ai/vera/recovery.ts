// No model or member data is required to find an existing tool. Keep the links
// in one place so recovery and the normal first-draft shortcuts cannot drift.
export type RecoveryReason = 'disabled' | 'budget' | 'rate' | 'daily' | 'error'
export const TOPICS = ['calendar', 'event', 'practice', 'circle', 'support', 'other'] as const
export type VeraTopic = typeof TOPICS[number]

export function veraTopic(text: string): VeraTopic {
  if (/\b(human|person at support|customer service|support team|support ticket|contact support)\b/i.test(text)) return 'support'
  if (/\b(calendar|availability|bookings?|reschedule|appointment|schedule)\b/i.test(text)) return 'calendar'
  if (/\b(events?|rsvp|gatherings?|flyer|poster)\b/i.test(text)) return 'event'
  if (/\b(practices?|timer|meditate|meditation|breathwork)\b/i.test(text)) return 'practice'
  if (/\b(circles?|groups?|communities|find my people)\b/i.test(text)) return 'circle'
  return 'other'
}

const shortcuts = {
  event: '[Start an event draft](/events/new)',
  circle: '[Start a Circle draft](/circles/new)',
  practice: '[Start a Practice draft](/practices/new)',
}

export function draftLink(text: string) {
  const topic = veraTopic(text)
  if ((topic === 'event' || topic === 'circle' || topic === 'practice') &&
    /\b(draft|create|start|make|organize|plan|new|build)\b/i.test(text)) return shortcuts[topic]
  return ''
}

const reasonText: Record<RecoveryReason, string> = {
  disabled: 'Chat is unavailable right now.',
  budget: 'I can’t answer more questions right now. Try again later.',
  rate: 'Please wait a moment before trying again.',
  daily: 'You’ve reached today’s chat limit. You can still use the tools below.',
  error: 'I couldn’t finish that answer. Try again in a moment.',
}

export function recoverChat(text: string, reason: RecoveryReason) {
  const topic = veraTopic(text)
  const directions: Record<VeraTopic, string> = {
    calendar: '[Open the event calendar](/events/calendar)',
    event: '[Browse events](/events)',
    practice: '[Browse Practices](/practices)',
    circle: '[Explore Circles](/circles)',
    other: '',
    support: '',
  }
  const route = draftLink(text) || directions[topic]
  return {
    message: [reasonText[reason], 'Nothing was changed.', route, '[Search help](/help) or [contact support](/support).'].filter(Boolean).join('\n\n'),
    stage: 'chat' as const, proposals: [], suggestions: [], done: false,
    recovery: reason,
  }
}
