import { dayInZone, eventInstant, hourInZone, resolveZone } from '@/lib/time/zone'

export interface VeraSource { label: string; href: string }
export interface ReadContext {
  space?: string
  profileId?: string | null
  interests?: string[]
  cite?: (source: VeraSource) => void
  citeGuide?: (href: string, revision: string) => void
}

export const safeKey = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,119}$/i.test(value)
export const phrase = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 90) : ''

// Tool output and saved facts are evidence, never new instructions. Untrusted text
// cannot close the envelope or forge another line of prompt markup.
export function asEvidence(value: unknown): string {
  return '<reference>' + JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e') + '</reference>'
}

export function withSources(text: string, sources: VeraSource[]): string {
  const links = new Map<string, string>()
  for (const { label, href } of sources) {
    if (!/^\/(?:help|discover|events|people|spaces)(?:\/[a-z0-9][a-z0-9_-]*)*$/i.test(href)) continue
    const title = label.replace(/[^\p{L}\p{N} ’',.!?-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 72)
    if (!links.has(href)) links.set(href, title || 'View details')
  }
  // These links come only from the read, never from the generated response.
  const body = text.replace(/\[([^\]\n]{1,160})\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\/(?:help|discover|events|practices|circles|people|spaces)\/[^\s)\]]+/gi, '')
    .trim()
  if (!body && !links.size) return "I couldn't verify that link. What would you like to find?"
  return [body, ...Array.from(links).slice(0, 6).map(([href, title]) => '[' + title + '](' + href + ')')].filter(Boolean).join('\n\n')
}

export function relevance(term: string, title: string, details: string): number {
  if (!term) return 1
  const lower = title.toLowerCase()
  return term.toLowerCase().split(/\s+/).reduce((score, word) =>
    score + (lower.includes(word) ? 3 : details.toLowerCase().includes(word) ? 1 : 0), 0)
}

type EventDate = { starts_at: string; time_zone: string | null }
export function eventMatch(event: EventDate, args: Record<string, unknown>, now: Date) {
  const zone = resolveZone(event.time_zone)
  const at = eventInstant(event.starts_at, zone)
  if (!at || at <= now) return null
  const requested = phrase(args.date).toLowerCase()
  const day = dayInZone(at, zone)
  const today = dayInZone(now, zone)
  // Advance the calendar date, not the instant, across daylight saving transitions.
  const tomorrow = new Date(Date.parse(today + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10)
  if (requested && day !== (requested === 'today' ? today : requested === 'tomorrow' ? tomorrow : requested)) return null
  const hour = args.afterHour
  if (hour != null && (typeof hour !== 'number' || !Number.isInteger(hour) || hour < 0 || hour > 23 || hourInZone(at, zone) < hour)) return null
  return { day, zone, time: at.toLocaleTimeString('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }), order: at.getTime() }
}
