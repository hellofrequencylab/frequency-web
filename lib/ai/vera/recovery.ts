// No model or member data is required to find an existing tool. Keep the links
// in one place so recovery and the normal first-draft shortcuts cannot drift.
export type RecoveryReason = 'disabled' | 'budget' | 'rate' | 'daily' | 'error'
export const TOPICS = ['calendar', 'event', 'practice', 'circle', 'support', 'other'] as const
export type VeraTopic = typeof TOPICS[number]

export function veraTopic(text: string): VeraTopic {
  if (/\b(human|person at support|customer service|support team|support ticket|contact support)\b/i.test(text)) return 'support'
  if (needsLiveSchedule(text)) return 'calendar'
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
  const route = topic === 'support' ? '' : needsLiveSchedule(text) ? scheduleHelp() : writingGuide(text) || draftLink(text) || directions[topic]
  return {
    message: [reasonText[reason], 'Nothing was changed.', route, route.includes('(/support)') ? '' : '[Search help](/help) or [contact support](/support).'].filter(Boolean).join('\n\n'),
    stage: 'chat' as const, proposals: [], suggestions: [], done: false,
    recovery: reason,
  }
}

/** Chat cannot see live free/busy. Never let the model infer an open slot from published events. */
export function needsLiveSchedule(text: string) {
  return /\b(?:when (?:am i|are we) (?:free|available)|(?:first|next|earliest|any) (?:free |available |open )?(?:slot|appointment|opening)|(?:check|see|read|show|find) (?:my |our )?(?:free time|availability)|(?:am i|are we) (?:available|free) (?:on|at|today|tomorrow)|(?:disconnected|offline) calendar|calendar (?:is )?(?:disconnected|offline))\b/i.test(text)
}

export function scheduleHelp(space?: string) {
  const link = space && /^[a-z0-9][a-z0-9_-]{0,119}$/i.test(space)
    ? '[Check the Space schedule](/spaces/' + space + '/calendar)'
    : '[Open the event calendar](/events/calendar)'
  return 'I can’t verify live availability here. Check your connected calendar before choosing a time. Public events alone can’t tell you when you’re free.\n\n' + link + '\n\n[Get help with calendars](/help) or [contact support](/support).'
}

/** Coaching remains useful when the model is off. Keep the member as the author. */
export function writingGuide(text: string) {
  if (!/\b(?:write|draft|compose|start|improve|rewrite|create|help|make)\b/i.test(text)) return ''
  if (/\b(?:bio|biography|about me)\b/i.test(text))
    return 'What would you like someone to know about you first? Start with that, add one thing you love doing, then say what you hope to find here.\n\n[Edit your profile](/settings/profile)'
  if (/\b(?:introduction|intro|introduce myself)\b/i.test(text))
    return 'Who are you introducing yourself to? Start with what connects you, share one detail about yourself and finish with a question.\n\n[Write your introduction](/feed)'
  if (/\b(?:feed post|post for (?:the |my )?feed|a post)\b/i.test(text))
    return 'What do you want people to take away? Lead with that thought, add one concrete example and end with an invitation.\n\n[Write your post](/feed)'
  return ''
}
