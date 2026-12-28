import { PLATFORM_POSTAL_LINE } from '@/lib/email-studio/postal'
import { mayWearTheme, readSiteStyle, type SiteStyle, type SiteThemeId } from '@/lib/theme/site-style'
import {
  celestialSeason, cyberwitchBrand, hexAccent, mindlessBrand, newWorldBrand, servicesBrand, siteLabel, travelLook, type KitLetterLinks,
} from '@/lib/theme/kit-letter-dials'
import { servicesKitEmail } from '@/lib/theme/services-kit-email'
import { newWorldKitEmail } from '@/lib/theme/new-world-kit-email'
import { cyberwitchKitEmail } from '@/lib/theme/cyberwitch-kit-email'
import { mindlessKitEmail } from '@/lib/theme/mindless-kit-email'
import { travelKitEmail } from '@/lib/theme/travel-kit-email'
import { celestialKitEmail } from '@/lib/theme/celestial-kit-email'
import { alloyMetal } from '@/lib/theme/alloy'
import { alloyKitEmail } from '@/lib/theme/alloy-kit-email'
import { copperArmoryKitEmail } from '@/lib/theme/copper-armory-kit-email'
import { meldKitEmail } from '@/lib/theme/meld-kit-email'
import { coworkKitEmail } from '@/lib/theme/cowork-kit-email'
import { hofKitEmail } from '@/lib/theme/hearts-on-fire-kit-email'
import { celestialTableKitEmail } from '@/lib/theme/celestial-table-kit-email'
import { shearKitEmail } from '@/lib/theme/shear-kit-email'
import { boutiqueKitEmail } from '@/lib/theme/boutique-kit-email'
import { designerKitNoteEmail } from '@/lib/theme/designer-kit-email'
import { networkKitNoteEmail } from '@/lib/theme/network-kit-email'
import { templeKitNoteEmail } from '@/lib/theme/temple-kit-email'
import { nocturneKitNoteEmail } from '@/lib/theme/nocturne-kit-email'
import { freeHumanNoteEmail } from '@/lib/theme/free-human-email'
import { houseKitNoteEmail, type HouseKitEmailTheme } from '@/lib/theme/house-kit-email'

// THE GIFT RECEIPT IN THE WEBSITE THEME'S OWN LETTER (LIVE-4898). A donor who gives to a Space whose website wears a theme
// with a letter builder gets their receipt in that theme's receipt letter instead of the platform receipt: the same facts
// (the fund, the amount, the date, the Space, the record line), the same subject, the same outbox and dedupe key. The
// Space owner's notice is not touched. A Space on a theme with no builder, or with no theme at all, gets null here and the
// caller (lib/billing/donation-receipt.ts) sends today's receipt byte for byte.
//
// WHICH LETTER: the eleven-letter kits use their own `receipt` type. The four-letter kits (Designer, Network, Temple,
// Nocturne, Free Human and the house kits) have a receipt builder that only knows a booking ("You are booked", "Add to
// calendar"), which would tell a donor something false, so they wear the kit's note frame with the receipt's facts in its
// feature block. A private theme must still be the Space's own (mayWearTheme). Dials: lib/theme/kit-letter-dials.ts.
//
// WORDS: plain facts and the platform receipt's own record line. No em dashes. PURE: no IO; the caller passes the links.

/** What the gift receipt says, whatever it wears. */
export interface KitGiftFacts {
  spaceName: string
  /** The fund's label, or "the fund". */
  fund: string
  /** The amount, formatted ("$20"), or null when there is none to print. */
  amount: string | null
  /** The day the gift settled, spelled out. */
  date: string
  /** The donor's own note, or null. */
  note: string | null
  /** The donor's display name, or null. */
  greetingName: string | null
  /** The Space's website, else its Space page. */
  siteUrl: string
  unsubscribeUrl: string
}

export interface KitGiftMail { html: string; text: string }

interface GiftContext extends KitGiftFacts, KitLetterLinks { style: SiteStyle }

type KitGift = (c: GiftContext) => KitGiftMail

const RECORD = 'Keep this email as your record of it.'
const NOT_A_PURCHASE = 'This is a gift, not a purchase, so nothing is being shipped and nothing renews.'

const hi = (c: GiftContext) => {
  const first = (c.greetingName ?? '').trim().split(/\s+/)[0] ?? ''
  return first ? `Hi ${first}. ` : ''
}
const lead = (c: GiftContext) =>
  `${hi(c)}${c.amount ? `Your ${c.amount} gift` : 'Your gift'} to ${c.fund} at ${c.spaceName} went through. ${RECORD}`
const cta = (c: GiftContext) => `Go to ${c.spaceName}`
/** The labelled facts, dropping any that are empty. */
const facts = (c: GiftContext): Array<{ label: string; value: string }> =>
  [
    { label: 'Fund', value: c.fund },
    { label: 'Space', value: c.spaceName },
    { label: 'Amount', value: c.amount ?? '' },
    { label: 'Date', value: c.date },
    { label: 'Your note', value: c.note ?? '' },
  ].filter((r) => r.value.trim().length > 0)
const footBrand = (c: GiftContext) => ({ name: c.spaceName, postalLine: PLATFORM_POSTAL_LINE, siteUrl: c.siteUrl, unsubscribeUrl: c.unsubscribeUrl })

// The Services family: its receipt lists What, Total and Date.
const servicesFacts = (c: GiftContext) => ({
  service: { name: c.fund, meta: `A gift to ${c.spaceName}`, price: c.amount ?? 'Gift' },
  when: c.date,
  whenNote: NOT_A_PURCHASE,
  lead: lead(c),
  ctaLabel: cta(c),
  ctaUrl: c.siteUrl,
})
const services: KitGift = (c) => servicesKitEmail('receipt', servicesBrand(c.style, c), servicesFacts(c))
const cyberwitch: KitGift = (c) => cyberwitchKitEmail('receipt', cyberwitchBrand(c.style, c), servicesFacts(c))
const mindless: KitGift = (c) => mindlessKitEmail('receipt', mindlessBrand(c.style, c), servicesFacts(c))
const newWorld: KitGift = (c) => newWorldKitEmail('receipt', newWorldBrand(c.style, c), servicesFacts(c))

const travel: KitGift = (c) => {
  const { mode, accent } = travelLook(c.style)
  return travelKitEmail('receipt', mode, { ...footBrand(c), accent }, {
    receipt: { kind: 'gift', item: `${c.fund} at ${c.spaceName}`, paid: c.amount ?? undefined, date: c.date, ctaLabel: cta(c) },
    ctaUrl: c.siteUrl,
  })
}

const celestial: KitGift = (c) =>
  celestialKitEmail('receipt', footBrand(c), { title: 'Receipt for your gift', lead: lead(c), rows: facts(c), season: celestialSeason(c.style), ctaUrl: c.siteUrl, ctaLabel: cta(c) })

const alloy: KitGift = (c) =>
  alloyKitEmail('receipt', alloyMetal(c.style.dials?.accent), footBrand(c), { lead: lead(c), rows: facts(c), ctaUrl: c.siteUrl, ctaLabel: cta(c) })

const copperArmory: KitGift = (c) =>
  copperArmoryKitEmail('receipt', c.style.dials?.register === 'day' ? 'day' : 'night', footBrand(c), { lead: lead(c), rows: facts(c), ctaUrl: c.siteUrl, ctaLabel: cta(c) })

const meld: KitGift = (c) => meldKitEmail('receipt', footBrand(c), { title: 'Your gift, on record', lead: lead(c), rows: facts(c), ctaUrl: c.siteUrl, ctaLabel: cta(c) })
const cowork: KitGift = (c) => coworkKitEmail('receipt', footBrand(c), { title: 'Your gift, on record', lead: lead(c), rows: facts(c), ctaUrl: c.siteUrl, ctaLabel: cta(c) })
const celestialTable: KitGift = (c) => celestialTableKitEmail('receipt', footBrand(c), { title: 'Receipt for your gift', lead: lead(c), rows: facts(c), ctaUrl: c.siteUrl, ctaLabel: cta(c) })

const heartsOnFire: KitGift = (c) =>
  hofKitEmail('receipt', footBrand(c), {
    heading: ['Thank you. ', 'Gift received.'],
    lead: lead(c),
    rows: facts(c).map((r) => [r.label, r.value] as [string, string]),
    ctaUrl: c.siteUrl,
    ctaLabel: cta(c),
  })

const shear: KitGift = (c) => shearKitEmail('receipt', footBrand(c), { lead: lead(c), rows: facts(c), ctaUrl: c.siteUrl, ctaLabel: cta(c) })
const boutique: KitGift = (c) => boutiqueKitEmail('receipt', footBrand(c), { lead: lead(c), rows: facts(c), ctaUrl: c.siteUrl, ctaLabel: cta(c) })

// The four-letter kits: the note frame, with the receipt in its feature block.
interface FourLetterBrand { spaceName: string; postalLine: string; siteUrl: string; siteLabel: string; unsubscribeUrl: string; manageUrl: string }
type NoteInput = {
  subject: string; title: string; em: string; lead: string; ctaLabel: string; ctaUrl: string
  feature: { kicker: string; title: string; paragraphs?: string[]; rows?: Array<{ lead: string; title: string; sub: string }>; ctaLabel: string; ctaUrl: string }
}

/** The receipt's facts as the note frame's rows: each row carries a second line, so none prints empty. */
const noteRows = (c: GiftContext) =>
  [
    { lead: 'Fund', title: c.fund, sub: `A gift to ${c.spaceName}` },
    ...(c.amount ? [{ lead: 'Amount', title: c.amount, sub: 'Paid in full' }] : []),
    { lead: 'Date', title: c.date, sub: 'The day it went through' },
    ...(c.note ? [{ lead: 'Note', title: c.note, sub: 'In your words' }] : []),
  ]

function fourLetter<B extends FourLetterBrand>(extra: (s: SiteStyle) => Omit<B, keyof FourLetterBrand>, note: (b: B, n: NoteInput) => KitGiftMail): KitGift {
  return (c) => {
    const brand = { ...extra(c.style), spaceName: c.spaceName, postalLine: PLATFORM_POSTAL_LINE, siteUrl: c.siteUrl, siteLabel: siteLabel(c.siteUrl), unsubscribeUrl: c.unsubscribeUrl, manageUrl: c.unsubscribeUrl } as B
    const mail = note(brand, {
      subject: `Your gift to ${c.spaceName}`,
      title: 'Thank you for',
      em: 'your gift.',
      lead: lead(c),
      ctaLabel: cta(c),
      ctaUrl: c.siteUrl,
      feature: {
        kicker: 'Receipt',
        title: c.fund,
        rows: noteRows(c),
        paragraphs: [NOT_A_PURCHASE],
        ctaLabel: cta(c),
        ctaUrl: c.siteUrl,
      },
    })
    return { html: mail.html, text: mail.text }
  }
}
const none = () => ({})
const house = (theme: HouseKitEmailTheme): KitGift =>
  fourLetter((s) => { const a = hexAccent(s); return { theme, ...(a ? { accent: a } : {}) } }, houseKitNoteEmail)

/** Site theme id to its gift receipt letter, New World included (owner card 2026-12-28, LIVE-4931). Left out: the themes
 *  with no letter builder (frequency, network, temple, daniel-tyack). */
export const KIT_GIFT_RECEIPTS: Readonly<Partial<Record<SiteThemeId, KitGift>>> = {
  services,
  cyberwitch,
  mindless,
  'new-world': newWorld,
  travel,
  celestial,
  alloy,
  'copper-armory': copperArmory,
  meld,
  cowork,
  'hearts-on-fire': heartsOnFire,
  'celestial-table': celestialTable,
  shear,
  boutique,
  designer: fourLetter(none, designerKitNoteEmail),
  'network-kit': fourLetter(none, networkKitNoteEmail),
  'temple-kit': fourLetter(none, templeKitNoteEmail),
  midnight: fourLetter(none, nocturneKitNoteEmail),
  'free-human': fourLetter(none, freeHumanNoteEmail),
  bold: house('bold'),
  wildheart: house('wildheart'),
  craftsman: house('craftsman'),
  'aiden-tyack': house('aiden-tyack'),
  'jack-up-the-vibe': house('jack-up-the-vibe'),
}

/** Whether a Space's saved site style maps to a gift receipt letter it may wear. Pure; reads no links. */
export function hasKitGiftReceipt(preferences: unknown, slug: string): boolean {
  const theme = readSiteStyle(preferences).theme
  return !!KIT_GIFT_RECEIPTS[theme] && mayWearTheme(theme, slug)
}

/** The donor's gift receipt in the Space's website theme letter, or null when the Space wears none (the caller then sends
 *  the platform receipt unchanged). */
export function kitGiftReceipt(input: KitGiftFacts & { preferences: unknown; slug: string }): KitGiftMail | null {
  const style = readSiteStyle(input.preferences)
  const kit = KIT_GIFT_RECEIPTS[style.theme]
  if (!kit || !mayWearTheme(style.theme, input.slug)) return null
  return kit({ ...input, style })
}
import { PLATFORM_POSTAL_LINE } from '@/lib/email-studio/postal'
import { mayWearTheme, readSiteStyle, type SiteStyle, type SiteThemeId } from '@/lib/theme/site-style'
import {
  celestialSeason, cyberwitchBrand, hexAccent, mindlessBrand, servicesBrand, siteLabel, travelLook, type KitLetterLinks,
} from '@/lib/theme/kit-letter-dials'
import { servicesKitEmail } from '@/lib/theme/services-kit-email'
import { cyberwitchKitEmail } from '@/lib/theme/cyberwitch-kit-email'
import { mindlessKitEmail } from '@/lib/theme/mindless-kit-email'
import { travelKitEmail } from '@/lib/theme/travel-kit-email'
import { celestialKitEmail } from '@/lib/theme/celestial-kit-email'
import { alloyMetal } from '@/lib/theme/alloy'
import { alloyKitEmail } from '@/lib/theme/alloy-kit-email'
import { copperArmoryKitEmail } from '@/lib/theme/copper-armory-kit-email'
import { meldKitEmail } from '@/lib/theme/meld-kit-email'
import { coworkKitEmail } from '@/lib/theme/cowork-kit-email'
import { hofKitEmail } from '@/lib/theme/hearts-on-fire-kit-email'
import { celestialTableKitEmail } from '@/lib/theme/celestial-table-kit-email'
import { shearKitEmail } from '@/lib/theme/shear-kit-email'
import { boutiqueKitEmail } from '@/lib/theme/boutique-kit-email'
import { designerKitNoteEmail } from '@/lib/theme/designer-kit-email'
import { networkKitNoteEmail } from '@/lib/theme/network-kit-email'
import { templeKitNoteEmail } from '@/lib/theme/temple-kit-email'
import { nocturneKitNoteEmail } from '@/lib/theme/nocturne-kit-email'
import { freeHumanNoteEmail } from '@/lib/theme/free-human-email'
import { houseKitNoteEmail, type HouseKitEmailTheme } from '@/lib/theme/house-kit-email'

// THE GIFT RECEIPT IN THE WEBSITE THEME'S OWN LETTER (LIVE-4898). A donor who gives to a Space whose website wears a theme
// with a letter builder gets their receipt in that theme's receipt letter instead of the platform receipt: the same facts
// (the fund, the amount, the date, the Space, the record line), the same subject, the same outbox and dedupe key. The
// Space owner's notice is not touched. A Space on a theme with no builder, or with no theme at all, gets null here and the
// caller (lib/billing/donation-receipt.ts) sends today's receipt byte for byte.
//
// WHICH LETTER: the eleven-letter kits use their own `receipt` type. The four-letter kits (Designer, Network, Temple,
// Nocturne, Free Human and the house kits) have a receipt builder that only knows a booking ("You are booked", "Add to
// calendar"), which would tell a donor something false, so they wear the kit's note frame with the receipt's facts in its
// feature block. A private theme must still be the Space's own (mayWearTheme). Dials: lib/theme/kit-letter-dials.ts.
//
// WORDS: plain facts and the platform receipt's own record line. No em dashes. PURE: no IO; the caller passes the links.

/** What the gift receipt says, whatever it wears. */
export interface KitGiftFacts {
  spaceName: string
  /** The fund's label, or "the fund". */
  fund: string
  /** The amount, formatted ("$20"), or null when there is none to print. */
  amount: string | null
  /** The day the gift settled, spelled out. */
  date: string
  /** The donor's own note, or null. */
  note: string | null
  /** The donor's display name, or null. */
  greetingName: string | null
  /** The Space's website, else its Space page. */
  siteUrl: string
  unsubscribeUrl: string
}

export interface KitGiftMail { html: string; text: string }

interface GiftContext extends KitGiftFacts, KitLetterLinks { style: SiteStyle }

type KitGift = (c: GiftContext) => KitGiftMail

const RECORD = 'Keep this email as your record of it.'
const NOT_A_PURCHASE = 'This is a gift, not a purchase, so nothing is being shipped and nothing renews.'

const hi = (c: GiftContext) => {
  const first = (c.greetingName ?? '').trim().split(/\s+/)[0] ?? ''
  return first ? `Hi ${first}. ` : ''
}
const lead = (c: GiftContext) =>
  `${hi(c)}${c.amount ? `Your ${c.amount} gift` : 'Your gift'} to ${c.fund} at ${c.spaceName} went through. ${RECORD}`
const cta = (c: GiftContext) => `Go to ${c.spaceName}`
/** The labelled facts, dropping any that are empty. */
const facts = (c: GiftContext): Array<{ label: string; value: string }> =>
  [
    { label: 'Fund', value: c.fund },
    { label: 'Space', value: c.spaceName },
    { label: 'Amount', value: c.amount ?? '' },
    { label: 'Date', value: c.date },
    { label: 'Your note', value: c.note ?? '' },
  ].filter((r) => r.value.trim().length > 0)
const footBrand = (c: GiftContext) => ({ name: c.spaceName, postalLine: PLATFORM_POSTAL_LINE, siteUrl: c.siteUrl, unsubscribeUrl: c.unsubscribeUrl })

// The Services family: its receipt lists What, Total and Date.
const servicesFacts = (c: GiftContext) => ({
  service: { name: c.fund, meta: `A gift to ${c.spaceName}`, price: c.amount ?? 'Gift' },
  when: c.date,
  whenNote: NOT_A_PURCHASE,
  lead: lead(c),
  ctaLabel: cta(c),
  ctaUrl: c.siteUrl,
})
const services: KitGift = (c) => servicesKitEmail('receipt', servicesBrand(c.style, c), servicesFacts(c))
const cyberwitch: KitGift = (c) => cyberwitchKitEmail('receipt', cyberwitchBrand(c.style, c), servicesFacts(c))
const mindless: KitGift = (c) => mindlessKitEmail('receipt', mindlessBrand(c.style, c), servicesFacts(c))

const travel: KitGift = (c) => {
  const { mode, accent } = travelLook(c.style)
  return travelKitEmail('receipt', mode, { ...footBrand(c), accent }, {
    receipt: { kind: 'gift', item: `${c.fund} at ${c.spaceName}`, paid: c.amount ?? undefined, date: c.date, ctaLabel: cta(c) },
    ctaUrl: c.siteUrl,
  })
}

const celestial: KitGift = (c) =>
  celestialKitEmail('receipt', footBrand(c), { title: 'Receipt for your gift', lead: lead(c), rows: facts(c), season: celestialSeason(c.style), ctaUrl: c.siteUrl, ctaLabel: cta(c) })

const alloy: KitGift = (c) =>
  alloyKitEmail('receipt', alloyMetal(c.style.dials?.accent), footBrand(c), { lead: lead(c), rows: facts(c), ctaUrl: c.siteUrl, ctaLabel: cta(c) })

const copperArmory: KitGift = (c) =>
  copperArmoryKitEmail('receipt', c.style.dials?.register === 'day' ? 'day' : 'night', footBrand(c), { lead: lead(c), rows: facts(c), ctaUrl: c.siteUrl, ctaLabel: cta(c) })

const meld: KitGift = (c) => meldKitEmail('receipt', footBrand(c), { title: 'Your gift, on record', lead: lead(c), rows: facts(c), ctaUrl: c.siteUrl, ctaLabel: cta(c) })
const cowork: KitGift = (c) => coworkKitEmail('receipt', footBrand(c), { title: 'Your gift, on record', lead: lead(c), rows: facts(c), ctaUrl: c.siteUrl, ctaLabel: cta(c) })
const celestialTable: KitGift = (c) => celestialTableKitEmail('receipt', footBrand(c), { title: 'Receipt for your gift', lead: lead(c), rows: facts(c), ctaUrl: c.siteUrl, ctaLabel: cta(c) })

const heartsOnFire: KitGift = (c) =>
  hofKitEmail('receipt', footBrand(c), {
    heading: ['Thank you. ', 'Gift received.'],
    lead: lead(c),
    rows: facts(c).map((r) => [r.label, r.value] as [string, string]),
    ctaUrl: c.siteUrl,
    ctaLabel: cta(c),
  })

const shear: KitGift = (c) => shearKitEmail('receipt', footBrand(c), { lead: lead(c), rows: facts(c), ctaUrl: c.siteUrl, ctaLabel: cta(c) })
const boutique: KitGift = (c) => boutiqueKitEmail('receipt', footBrand(c), { lead: lead(c), rows: facts(c), ctaUrl: c.siteUrl, ctaLabel: cta(c) })

// The four-letter kits: the note frame, with the receipt in its feature block.
interface FourLetterBrand { spaceName: string; postalLine: string; siteUrl: string; siteLabel: string; unsubscribeUrl: string; manageUrl: string }
type NoteInput = {
  subject: string; title: string; em: string; lead: string; ctaLabel: string; ctaUrl: string
  feature: { kicker: string; title: string; paragraphs?: string[]; rows?: Array<{ lead: string; title: string; sub: string }>; ctaLabel: string; ctaUrl: string }
}

/** The receipt's facts as the note frame's rows: each row carries a second line, so none prints empty. */
const noteRows = (c: GiftContext) =>
  [
    { lead: 'Fund', title: c.fund, sub: `A gift to ${c.spaceName}` },
    ...(c.amount ? [{ lead: 'Amount', title: c.amount, sub: 'Paid in full' }] : []),
    { lead: 'Date', title: c.date, sub: 'The day it went through' },
    ...(c.note ? [{ lead: 'Note', title: c.note, sub: 'In your words' }] : []),
  ]

function fourLetter<B extends FourLetterBrand>(extra: (s: SiteStyle) => Omit<B, keyof FourLetterBrand>, note: (b: B, n: NoteInput) => KitGiftMail): KitGift {
  return (c) => {
    const brand = { ...extra(c.style), spaceName: c.spaceName, postalLine: PLATFORM_POSTAL_LINE, siteUrl: c.siteUrl, siteLabel: siteLabel(c.siteUrl), unsubscribeUrl: c.unsubscribeUrl, manageUrl: c.unsubscribeUrl } as B
    const mail = note(brand, {
      subject: `Your gift to ${c.spaceName}`,
      title: 'Thank you for',
      em: 'your gift.',
      lead: lead(c),
      ctaLabel: cta(c),
      ctaUrl: c.siteUrl,
      feature: {
        kicker: 'Receipt',
        title: c.fund,
        rows: noteRows(c),
        paragraphs: [NOT_A_PURCHASE],
        ctaLabel: cta(c),
        ctaUrl: c.siteUrl,
      },
    })
    return { html: mail.html, text: mail.text }
  }
}
const none = () => ({})
const house = (theme: HouseKitEmailTheme): KitGift =>
  fourLetter((s) => { const a = hexAccent(s); return { theme, ...(a ? { accent: a } : {}) } }, houseKitNoteEmail)

/** Site theme id to its gift receipt letter. Left out on purpose: `new-world` (its contact receipt waits on an owner call,
 *  LIVE-4897, so its gift receipt waits with it) and the themes with no letter builder (frequency, network, temple,
 *  daniel-tyack). */
export const KIT_GIFT_RECEIPTS: Readonly<Partial<Record<SiteThemeId, KitGift>>> = {
  services,
  cyberwitch,
  mindless,
  travel,
  celestial,
  alloy,
  'copper-armory': copperArmory,
  meld,
  cowork,
  'hearts-on-fire': heartsOnFire,
  'celestial-table': celestialTable,
  shear,
  boutique,
  designer: fourLetter(none, designerKitNoteEmail),
  'network-kit': fourLetter(none, networkKitNoteEmail),
  'temple-kit': fourLetter(none, templeKitNoteEmail),
  midnight: fourLetter(none, nocturneKitNoteEmail),
  'free-human': fourLetter(none, freeHumanNoteEmail),
  bold: house('bold'),
  wildheart: house('wildheart'),
  craftsman: house('craftsman'),
  'aiden-tyack': house('aiden-tyack'),
  'jack-up-the-vibe': house('jack-up-the-vibe'),
}

/** Whether a Space's saved site style maps to a gift receipt letter it may wear. Pure; reads no links. */
export function hasKitGiftReceipt(preferences: unknown, slug: string): boolean {
  const theme = readSiteStyle(preferences).theme
  return !!KIT_GIFT_RECEIPTS[theme] && mayWearTheme(theme, slug)
}

/** The donor's gift receipt in the Space's website theme letter, or null when the Space wears none (the caller then sends
 *  the platform receipt unchanged). */
export function kitGiftReceipt(input: KitGiftFacts & { preferences: unknown; slug: string }): KitGiftMail | null {
  const style = readSiteStyle(input.preferences)
  const kit = KIT_GIFT_RECEIPTS[style.theme]
  if (!kit || !mayWearTheme(style.theme, input.slug)) return null
  return kit({ ...input, style })
}
