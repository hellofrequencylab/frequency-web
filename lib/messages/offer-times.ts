// OFFER OPEN TIMES IN A CONVERSATION (BOOK-022). When someone asks "can I come in Thursday" in a Space
// conversation, the owner taps Offer times: three real open times, each with a link that opens the Book
// page on that time, are added to the reply they are writing. The owner reads it and sends it.
//
// No model writes a word of it. Every line is built here from the Space's own open slots, so it can only
// offer a time the Book page would also offer, and the link books through the same checked path as any
// other booking (the time is checked again when the person confirms). Nothing is sent by this module:
// the reply stays the owner's to send.
//
// Pure and client-safe: the read lives in ./offer-times-read.ts.

interface OfferSlot {
  /** A true instant (UTC ISO), as the slot reader hands it over. */
  startsAt: string
}

const DAY_MS = 86_400_000

function dayKey(instantIso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instantIso))
}

/**
 * The times to offer: the first open time on each of the next days that has one, up to `max`, so the
 * person gets a spread of days and not three slots in one morning. When fewer days are open, the rest are
 * filled with the next open times at least two hours apart. Soonest first. Total.
 */
export function pickOfferTimes(slots: readonly OfferSlot[], timeZone: string, max = 3): OfferSlot[] {
  const sorted = slots.filter((s) => !Number.isNaN(Date.parse(s.startsAt))).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
  const picked: OfferSlot[] = []
  const days = new Set<string>()
  for (const slot of sorted) {
    if (picked.length >= max) break
    const key = dayKey(slot.startsAt, timeZone)
    if (days.has(key)) continue
    days.add(key)
    picked.push(slot)
  }
  for (const slot of sorted) {
    if (picked.length >= max) break
    if (picked.some((p) => Math.abs(Date.parse(p.startsAt) - Date.parse(slot.startsAt)) < DAY_MS / 12)) continue
    picked.push(slot)
  }
  return picked.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
}

/** "Thu, Dec 3, 2:00 PM PST": the day and the time in the Space's booking zone, with the zone said. */
export function offerTimeLabel(instantIso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(instantIso))
}

/** The Book page link for one time. `serviceId` is set when the Space books by service. */
export function offerTimeUrl(bookUrl: string, startsAt: string, serviceId: string | null): string {
  const query = new URLSearchParams()
  if (serviceId) query.set('service', serviceId)
  query.set('at', new Date(startsAt).toISOString())
  return `${bookUrl}?${query.toString()}`
}

/**
 * The block added to the owner's reply, or null when there is no open time to offer. Plain text, one time
 * a line, each with its own link, then the link to every open time.
 */
export function offerTimesText(input: {
  slots: readonly OfferSlot[]
  timeZone: string
  bookUrl: string
  serviceId: string | null
  serviceName: string | null
}): string | null {
  const times = pickOfferTimes(input.slots, input.timeZone)
  if (times.length === 0) return null
  const what = input.serviceName?.trim() ? ` for ${input.serviceName.trim()}` : ''
  const head = times.length === 1 ? `Here is the next open time${what}:` : `Here are ${times.length === 2 ? 'two' : 'three'} open times${what}:`
  const lines = times.map((t) => `${offerTimeLabel(t.startsAt, input.timeZone)}: ${offerTimeUrl(input.bookUrl, t.startsAt, input.serviceId)}`)
  const all = input.serviceId ? `${input.bookUrl}?service=${encodeURIComponent(input.serviceId)}` : input.bookUrl
  return [head, ...lines, `Tap a time to book it. Every open time is here: ${all}`].join('\n')
}

/** Add the block under whatever the owner has already written, without touching their words. */
export function appendOffer(body: string, offer: string): string {
  const own = body.replace(/\s+$/, '')
  return own ? `${own}\n\n${offer}` : offer
}
