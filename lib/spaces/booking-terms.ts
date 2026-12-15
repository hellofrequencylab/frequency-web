// WHAT A BOOKER IS TOLD BEFORE THEY BOOK, the pure half (LIVE-3887). A live walkthrough of a salon's booking
// setup found three things an owner could not say: a service length off the short list (40, 75, 105 minutes),
// what a service costs, and the cancellation policy. This module holds the rules the settings forms, the
// server save, the booking pages and the emails all read:
//
//   * LENGTH   any whole length from 5 to 480 minutes, in 5 minute steps (the server's own range).
//   * PRICE    a service's price is one of three kinds. `paid` is the price a booking takes when the Space
//              has payments on (LIVE-2594, the meaning a price always had). `shown` is a set price that is
//              only shown, and paid in person. `from` is a starting price ("From $65"), also only shown.
//              The kind is kept on the Space's `preferences` by service id, so no migration.
//   * POLICY   the Space's booking policy, a few plain lines, kept on the Space's `preferences`.
//
// PURE and client-safe: no IO, no server import.

import { formatPriceCents } from '@/lib/commerce/types'

// ── Length ──────────────────────────────────────────────────────────────────────────────────────

/** The shortest and longest service the server accepts (cleanServiceInput in lib/spaces/booking.ts). */
export const SERVICE_MINUTES_MIN = 5
export const SERVICE_MINUTES_MAX = 480
/** The step the owner picks a length in. */
export const SERVICE_MINUTES_STEP = 5

/** A length the owner typed, as whole minutes, or null when it is not one a service can run:
 *  5 to 480 minutes, in 5 minute steps. Total. */
export function parseServiceMinutes(raw: unknown): number | null {
  const text = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : ''
  if (!/^\d{1,3}$/.test(text)) return null
  const n = Number(text)
  if (n < SERVICE_MINUTES_MIN || n > SERVICE_MINUTES_MAX || n % SERVICE_MINUTES_STEP !== 0) return null
  return n
}

/** A length in words an owner can check at a glance: "40 minutes", "1 hour 15 minutes". Total. */
export function serviceLengthWords(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  const hours = h === 0 ? '' : h === 1 ? '1 hour' : `${h} hours`
  const mins = m === 0 ? '' : m === 1 ? '1 minute' : `${m} minutes`
  return [hours, mins].filter(Boolean).join(' ') || '0 minutes'
}

// ── Price ───────────────────────────────────────────────────────────────────────────────────────

/** How a service's price works. See the head of this file. */
export type ServicePriceMode = 'paid' | 'shown' | 'from'

/** The highest price the form accepts, in cents ($100,000). */
const SERVICE_PRICE_MAX_CENTS = 10_000_000

/** A price the owner typed in dollars ("65", "65.50", "$1,200"), as cents. A blank field is no price
 *  (`null`); anything unreadable, negative or over the cap is `undefined`. Total. */
export function parseServicePrice(raw: unknown): number | null | undefined {
  if (typeof raw !== 'string') return undefined
  const text = raw.trim().replace(/^\$/, '').replace(/,/g, '').trim()
  if (!text) return null
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(text)) return undefined
  const cents = Math.round(Number(text) * 100)
  if (cents === 0) return null
  return cents <= SERVICE_PRICE_MAX_CENTS ? cents : undefined
}

/** A stored price as the dollars the form shows ("65", "65.50"); '' for no price. Total. */
export function servicePriceInput(cents: number | null | undefined): string {
  if (typeof cents !== 'number' || !Number.isFinite(cents) || cents <= 0) return ''
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2)
}

/** The price line a booker reads: "$65", "From $65", or null when the service names no price. Total. */
export function servicePriceLabel(service: { priceCents?: number | null; priceMode?: ServicePriceMode | null }): string | null {
  const cents = service.priceCents
  if (typeof cents !== 'number' || !Number.isFinite(cents) || cents <= 0) return null
  const price = formatPriceCents(cents)
  return service.priceMode === 'from' ? `From ${price}` : price
}

/** The key on `spaces.preferences`: a map of service id to 'shown' or 'from'. A service that is not in
 *  the map is 'paid', which is what every priced service was before this key existed. */
const PRICE_MODES_PREF_KEY = 'bookingPriceModes'

/** Read the price kinds off a Space's preferences. Anything unreadable is dropped. Total. */
export function readServicePriceModes(preferences: unknown): Record<string, Exclude<ServicePriceMode, 'paid'>> {
  const raw = preferences && typeof preferences === 'object' ? (preferences as Record<string, unknown>)[PRICE_MODES_PREF_KEY] : null
  const out: Record<string, Exclude<ServicePriceMode, 'paid'>> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [id, mode] of Object.entries(raw as Record<string, unknown>)) {
    if (mode === 'shown' || mode === 'from') out[id] = mode
  }
  return out
}

/** One service's price kind, given the Space's map. Total. */
export function servicePriceModeOf(modes: Record<string, string>, serviceId: string): ServicePriceMode {
  const mode = modes[serviceId]
  return mode === 'shown' || mode === 'from' ? mode : 'paid'
}

/** A price kind as a caller sent it. Anything else is 'paid'. Total. */
export function cleanServicePriceMode(raw: unknown): ServicePriceMode {
  return raw === 'shown' || raw === 'from' ? raw : 'paid'
}

/** The preferences patch that saves the price kinds (this key only). 'paid' services are left out. */
export function servicePriceModesPatch(modes: Record<string, ServicePriceMode>): Record<string, unknown> {
  const kept: Record<string, string> = {}
  for (const [id, mode] of Object.entries(modes)) if (mode === 'shown' || mode === 'from') kept[id] = mode
  return { [PRICE_MODES_PREF_KEY]: kept }
}

// ── Groups (LIVE-3912) ──────────────────────────────────────────────────────────────────────────

/** The key on `spaces.preferences`: a map of service id to the group it sits under on the Book page. */
const CATEGORIES_PREF_KEY = 'bookingCategories'

/** A group name as saved: trimmed, one line, at most 60 characters; blank reads as none. Total. */
export function cleanServiceCategory(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const t = v.replace(/\s+/g, ' ').trim().slice(0, 60)
  return t || null
}

/** Read the groups off a Space's preferences. Anything unreadable is dropped. Total. */
export function readServiceCategories(preferences: unknown): Record<string, string> {
  const raw = preferences && typeof preferences === 'object' ? (preferences as Record<string, unknown>)[CATEGORIES_PREF_KEY] : null
  const out: Record<string, string> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [id, name] of Object.entries(raw as Record<string, unknown>)) {
    const clean = cleanServiceCategory(name)
    if (clean) out[id] = clean
  }
  return out
}

/** The preferences patch that saves the groups (this key only). Services with no group are left out. */
export function serviceCategoriesPatch(groups: Record<string, string | null>): Record<string, unknown> {
  const kept: Record<string, string> = {}
  for (const [id, name] of Object.entries(groups)) {
    const clean = cleanServiceCategory(name)
    if (clean) kept[id] = clean
  }
  return { [CATEGORIES_PREF_KEY]: kept }
}

// ── Policy ──────────────────────────────────────────────────────────────────────────────────────

/** The longest policy an owner can write. */
export const BOOKING_POLICY_MAX = 800

/** The key on `spaces.preferences`. */
const BOOKING_POLICY_PREF_KEY = 'bookingPolicy'

/** Tidy an owner's policy: trimmed lines, no more than one blank line in a row, capped. Total. */
export function cleanBookingPolicy(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, BOOKING_POLICY_MAX)
    .trim()
}

/** Read the policy off a Space's preferences. '' when the owner wrote none. Total. */
export function readBookingPolicy(preferences: unknown): string {
  const p = preferences && typeof preferences === 'object' ? (preferences as Record<string, unknown>)[BOOKING_POLICY_PREF_KEY] : null
  return cleanBookingPolicy(p)
}

/** The preferences patch that saves the policy (this key only). */
export function bookingPolicyPatch(policy: unknown): Record<string, unknown> {
  return { [BOOKING_POLICY_PREF_KEY]: cleanBookingPolicy(policy) }
}
