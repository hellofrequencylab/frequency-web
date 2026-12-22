// GIFT CARD CODES (SCAN-1463, owner ruling 2026-12-01: "Hand redeem now, online later"). PURE.
//
// A product whose delivery is 'gift_card' (lib/commerce/delivery.ts) issues one code per unit when
// its order is paid, worth what that unit cost. The codes live on the order itself, in
// `commerce_orders.metadata.giftCards`, so no table is needed: the order is already the record of
// who bought what from whom, the seller already reads their orders, and a refund already finds it.
// The selling Space redeems a code by hand from its Orders tab, in part or in full (SCAN-1464).
// Online spending later reads the same records.
//
// Everything here is total and side-effect free except `newGiftCode`, which draws randomness.

interface GiftCardRedemption {
  cents: number
  at: string
  /** The profile that took the value, or null when unknown. */
  by: string | null
  note?: string
  /** Spent online (SCAN-1465): the order it paid toward, so a refund or an abandoned checkout can put
   *  exactly that value back, once. */
  orderId?: string
  /** A give-back (SCAN-1465): this entry returns the value `orderId` took. Its `cents` is negative. */
  reversal?: true
}

export interface GiftCardRecord {
  code: string
  /** The order line (commerce_order_items.id) and which unit of it this code is. */
  itemId: string
  unit: number
  initialCents: number
  balanceCents: number
  currency: string
  issuedAt: string
  redemptions: GiftCardRedemption[]
}

interface GiftCardLine {
  itemId: string
  qty: number
  unitCents: number
}

/** No 0/O, 1/I/L: a code is read aloud at a front desk and typed from a phone. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** A new code, e.g. GIFT-7KQ2-M9XA-P3RT (60 bits). Draws from Web Crypto. */
export function newGiftCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  // Rejection sampling: only bytes below the largest multiple of the alphabet size are used, so every
  // character is equally likely (a plain modulo would favour the first few letters).
  const limit = 256 - (256 % ALPHABET.length)
  let out = ''
  while (out.length < 12) {
    for (const b of random(12)) {
      if (b < limit && out.length < 12) out += ALPHABET[b % ALPHABET.length]
    }
  }
  return `GIFT-${out.slice(0, 4)}-${out.slice(4, 8)}-${out.slice(8, 12)}`
}

/** Normalize what a seller types: case, spaces and missing dashes. PURE. */
export function normalizeGiftCode(raw: string): string {
  const s = (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const body = s.startsWith('GIFT') ? s.slice(4) : s
  if (body.length !== 12) return (raw || '').trim().toUpperCase()
  return `GIFT-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`
}

/** Read the stored records off an order's metadata, dropping anything malformed. PURE. */
export function readGiftCards(metadata: unknown): GiftCardRecord[] {
  const raw = metadata && typeof metadata === 'object' ? (metadata as Record<string, unknown>).giftCards : null
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (c): c is GiftCardRecord =>
      !!c &&
      typeof c === 'object' &&
      typeof (c as GiftCardRecord).code === 'string' &&
      typeof (c as GiftCardRecord).itemId === 'string' &&
      Number.isInteger((c as GiftCardRecord).initialCents) &&
      Number.isInteger((c as GiftCardRecord).balanceCents),
  ).map((c) => ({ ...c, redemptions: Array.isArray(c.redemptions) ? c.redemptions : [] }))
}

/**
 * The records an order should hold: every existing one kept as is, plus one new code for each unit
 * of each gift card line that has none yet. Idempotent: running it twice adds nothing the second
 * time, which is what lets a retried settle call it safely. PURE apart from `makeCode`.
 */
export function planGiftCards(
  lines: GiftCardLine[],
  existing: GiftCardRecord[],
  opts: { currency: string; now: string; makeCode?: () => string },
): { cards: GiftCardRecord[]; added: number } {
  const have = new Set(existing.map((c) => `${c.itemId}:${c.unit}`))
  const taken = new Set(existing.map((c) => c.code))
  const make = opts.makeCode ?? (() => newGiftCode())
  const cards = [...existing]
  let added = 0
  for (const line of lines) {
    if (!(line.unitCents > 0)) continue
    for (let unit = 0; unit < Math.max(0, Math.floor(line.qty)); unit++) {
      if (have.has(`${line.itemId}:${unit}`)) continue
      let code = make()
      while (taken.has(code)) code = make()
      taken.add(code)
      cards.push({
        code,
        itemId: line.itemId,
        unit,
        initialCents: line.unitCents,
        balanceCents: line.unitCents,
        currency: opts.currency,
        issuedAt: opts.now,
        redemptions: [],
      })
      added++
    }
  }
  return { cards, added }
}

/** Take `cents` off a card. Refuses zero, negatives, fractions and more than the balance. PURE. */
export function redeemGiftCard(
  card: GiftCardRecord,
  cents: number,
  by: string | null,
  now: string,
  note?: string,
  orderId?: string,
): { ok: true; card: GiftCardRecord } | { ok: false; error: string } {
  if (!Number.isInteger(cents) || cents <= 0) return { ok: false, error: 'Enter an amount above zero.' }
  if (card.balanceCents <= 0) return { ok: false, error: 'This gift card has been used up.' }
  if (cents > card.balanceCents) return { ok: false, error: 'That is more than is left on this gift card.' }
  const trimmed = note?.trim().slice(0, 200)
  return {
    ok: true,
    card: {
      ...card,
      balanceCents: card.balanceCents - cents,
      redemptions: [...card.redemptions, { cents, at: now, by, ...(trimmed ? { note: trimmed } : {}), ...(orderId ? { orderId } : {}) }],
    },
  }
}

/**
 * Put back what an online order took off a card (SCAN-1465): an abandoned checkout, a failed one, a
 * full refund. Only ever the value that order took, and only once: a second call, or a call for an
 * order that took nothing, returns null and changes nothing. PURE.
 */
export function restoreGiftCard(card: GiftCardRecord, orderId: string, now: string): GiftCardRecord | null {
  const took = card.redemptions.filter((r) => r.orderId === orderId && !r.reversal).reduce((sum, r) => sum + r.cents, 0)
  if (!(took > 0)) return null
  if (card.redemptions.some((r) => r.orderId === orderId && r.reversal)) return null
  return {
    ...card,
    balanceCents: Math.min(card.initialCents, card.balanceCents + took),
    redemptions: [...card.redemptions, { cents: -took, at: now, by: null, note: 'Given back: the online order did not go through or was refunded', orderId, reversal: true }],
  }
}

/** How much of a card an online order spends: all of it up to the cart, less the smallest card charge
 *  Stripe takes (50 cents), so the rest still goes on a card. 0 when the card cannot help. PURE. */
export const GIFT_CARD_MIN_CHARGE_CENTS = 50
export function giftCardSpendCents(balanceCents: number, cartCents: number): number {
  if (!Number.isInteger(balanceCents) || !Number.isInteger(cartCents)) return 0
  return Math.max(0, Math.min(balanceCents, cartCents - GIFT_CARD_MIN_CHARGE_CENTS))
}
