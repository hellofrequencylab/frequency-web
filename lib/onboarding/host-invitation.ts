import { HOME_TZ } from '@/lib/time/home-zone'
import { eventInstant } from '@/lib/time/zone'
import { funnelQuery, funnelRecord, type FunnelContext } from './funnel-context'

/** Keep the approved campaign and place, never an arbitrary redirect or typed contact detail. */
export function gatheringHref(ctx: FunnelContext): string {
  const record = funnelRecord(ctx)
  const params = new URLSearchParams(funnelQuery(record))
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'] as const) {
    const value = record[key]
    if (value && /^[a-z0-9_-]{1,64}$/i.test(value)) params.set(key, value)
  }
  return '/post-your-event' + (params.size ? '?' + params.toString() : '')
}

export const TASTER_SLUG = 'business-of-community-free-taster-jan-19'
// Events store the local clock as UTC parts. Only the display cutoff is an instant.
export const TASTER_START = '2027-01-19T10:00:00Z'
export const TASTER_ZONE = HOME_TZ
const tasterInstant = eventInstant(TASTER_START, TASTER_ZONE)?.getTime() ?? 0

export function tasterWindow(now: number): boolean {
  return now >= Date.parse('2027-01-01T08:00:00Z') && now < tasterInstant
}
