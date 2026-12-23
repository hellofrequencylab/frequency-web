/** How each trigger reads to a person. The stored value stays the event name. */
const AUTOMATION_TRIGGER_LABELS: Record<string, string> = {
  'practice.verified': 'Logs a verified practice',
  event_attend: 'Checks in at an event',
  node_capture: 'Scans a code or place',
  'circle.joined': 'Joins a Circle',
  post_create: 'Posts to the feed',
}

export function triggerLabel(key: string): string {
  return AUTOMATION_TRIGGER_LABELS[key] ?? key.replace(/[._]/g, ' ')
}
