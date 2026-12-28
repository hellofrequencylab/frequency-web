import { PLATFORM_POSTAL_LINE } from '@/lib/email-studio/postal'
import type { SiteStyle, SiteThemeId } from '@/lib/theme/site-style'
import { SERVICES_ACCENTS } from '@/lib/theme/services'
import { servicesKitEmail } from '@/lib/theme/services-kit-email'
import { CYBERWITCH_ACCENTS } from '@/lib/theme/cyberwitch'
import { cyberwitchKitEmail } from '@/lib/theme/cyberwitch-kit-email'
import { MINDLESS_ACCENTS } from '@/lib/theme/mindless'
import { mindlessKitEmail } from '@/lib/theme/mindless-kit-email'
import { TRAVEL_ACCENTS } from '@/lib/theme/travel'
import { travelKitEmail } from '@/lib/theme/travel-kit-email'
import { CELESTIAL_ACCENTS } from '@/lib/theme/celestial'
import { celestialKitEmail } from '@/lib/theme/celestial-kit-email'
import { alloyMetal } from '@/lib/theme/alloy'
import { alloyKitEmail } from '@/lib/theme/alloy-kit-email'
import { designerKitNoteEmail, designerKitWelcomeEmail } from '@/lib/theme/designer-kit-email'
import { networkKitNoteEmail, networkKitWelcomeEmail } from '@/lib/theme/network-kit-email'
import { templeKitNoteEmail, templeKitWelcomeEmail } from '@/lib/theme/temple-kit-email'
import { nocturneKitNoteEmail, nocturneKitWelcomeEmail } from '@/lib/theme/nocturne-kit-email'
import { freeHumanNoteEmail, freeHumanWelcomeEmail } from '@/lib/theme/free-human-email'
import { houseKitNoteEmail, houseKitWelcomeEmail, type HouseKitEmailTheme } from '@/lib/theme/house-kit-email'

// EVERY THEME'S OWN LETTER ON THE CONTACT RECEIPT (LIVE-4897). lib/crm/contact-ack-themed.ts dresses the website contact
// receipt (a message receipt, or the list welcome on a Subscribe form) in the kit letters of the private themes and their
// two public twins. This map adds every other theme that has a letter builder in lib/theme, one entry per site theme id
// (readSiteStyle(preferences).theme): the builder's welcome on a signup, its inquiry (or, for the four-letter kits, its
// note) on a message. Same facts, same rate limit, same suppression: the caller is unchanged.
//
// DIALS: a builder's register, type voice, corners or accent follow the Space's saved site style when it is stored on
// preferences (style.dials, style.look); anything not stored keeps the kit's own default. An accent is honoured only when
// it names one of the theme's own swatches (by id or hex), or for the kits that take any hex.
//
// WORDS: the kit's own labels plus neutral lines. Nothing here promises a reply time, names a person or states a number.
// PURE: no IO; the caller passes the style and the links.

/** What one kit letter needs to know about the receipt. */
export interface KitAckContext {
  style: SiteStyle
  spaceName: string
  /** "Hi Sam. " or empty. */
  hi: string
  /** What the visitor wrote, clipped; absent on a signup. */
  quote?: string
  signup: boolean
  siteUrl: string
  unsubscribeUrl: string
}

export interface KitAckMail { subject: string; html: string; text: string }

type KitAck = (c: KitAckContext) => KitAckMail

const HEX6 = /^#[0-9a-f]{6}$/i

/** The theme swatch an accent dial names, by id or by hex; else null (the kit's own accent stands). */
function swatch<T extends { accent: string }>(accent: string | undefined, presets: Record<string, T> | readonly (T & { id: string })[]): T | null {
  if (!accent) return null
  const want = accent.trim().toLowerCase()
  const list: Array<[string, T]> = Array.isArray(presets) ? presets.map((p) => [p.id, p] as [string, T]) : Object.entries(presets)
  return list.find(([id, p]) => id === want || p.accent.toLowerCase() === want)?.[1] ?? null
}

const subjectOf = (c: KitAckContext) => (c.signup ? `You are on the ${c.spaceName} list` : `Thanks for writing to ${c.spaceName}`)
const siteLabel = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '')
const corners = (c: KitAckContext) => c.style.look.corners ?? undefined

// The neutral lines every kit shares.
const signupLead = (c: KitAckContext) => `${c.hi}You are on the ${c.spaceName} list. News from ${c.spaceName} comes to this address.`
const messageLead = (c: KitAckContext) => `${c.hi}Your message reached ${c.spaceName}. Any reply will come to this email address.`
const signupSteps = (c: KitAckContext): [{ title: string; sub: string }, { title: string; sub: string }, { title: string; sub: string }] => [
  { title: 'You are on the list', sub: `News from ${c.spaceName} comes to this address.` },
  { title: 'See what is on', sub: 'The website has the latest.' },
  { title: 'Leave any time', sub: 'Every email has a link to unsubscribe.' },
]
const youWrote = (c: KitAckContext) => [{ lead: '', title: 'Your message', sub: c.quote ?? 'It reached us.' }]

// The Services family (Services, CyberWitch, Mindless) signs as `owner` and quotes its first word. The receipt has no
// owner's name, so it signs as the Space: the spaces are non-breaking so the whole name stands where the first name would.
const signer = (name: string) => name.replace(/ /g, '\u00a0')

const services: KitAck = (c) => {
  const s = swatch(c.style.dials?.accent, SERVICES_ACCENTS) ?? SERVICES_ACCENTS.tide
  const t = c.style.dials?.type
  const voice: 'charge' | 'caps' | 'editorial' | undefined = t === 'charge' || t === 'caps' || t === 'editorial' ? t : undefined
  const brand = {
    name: c.spaceName, owner: signer(c.spaceName), postalLine: PLATFORM_POSTAL_LINE, siteUrl: c.siteUrl, siteLabel: siteLabel(c.siteUrl), unsubscribeUrl: c.unsubscribeUrl,
    accent: { fill: s.accent, text: s.text },
    register: c.style.dials?.register === 'day' ? ('day' as const) : ('night' as const),
    ...(voice ? { type: voice } : {}),
    corners: corners(c),
  }
  const mail = c.signup
    ? servicesKitEmail('welcome', brand, { lead: signupLead(c), rows: signupSteps(c).map((r) => ({ lead: '', ...r })), ctaLabel: 'Visit the site', quote: 'Thanks for joining the list.' })
    : servicesKitEmail('inquiry', brand, { lead: messageLead(c), rows: youWrote(c), ctaLabel: 'Visit the site' })
  return { ...mail, subject: subjectOf(c) }
}

const cyberwitch: KitAck = (c) => {
  const s = swatch(c.style.dials?.accent, CYBERWITCH_ACCENTS) ?? CYBERWITCH_ACCENTS.hex
  const brand = { name: c.spaceName, owner: signer(c.spaceName), postalLine: PLATFORM_POSTAL_LINE, siteUrl: c.siteUrl, siteLabel: siteLabel(c.siteUrl), unsubscribeUrl: c.unsubscribeUrl, accent: { fill: s.accent, text: s.text }, corners: corners(c) }
  const mail = c.signup
    ? cyberwitchKitEmail('welcome', brand, { lead: signupLead(c), rows: signupSteps(c).map((r) => ({ lead: '', ...r })), ctaLabel: 'Visit the site', quote: 'Thanks for joining the list.' })
    : cyberwitchKitEmail('inquiry', brand, { lead: messageLead(c), rows: youWrote(c), ctaLabel: 'Visit the site' })
  return { ...mail, subject: subjectOf(c) }
}

const mindless: KitAck = (c) => {
  const s = swatch(c.style.dials?.accent, MINDLESS_ACCENTS) ?? MINDLESS_ACCENTS.yellow
  const brand = { name: c.spaceName, owner: signer(c.spaceName), postalLine: PLATFORM_POSTAL_LINE, siteUrl: c.siteUrl, siteLabel: siteLabel(c.siteUrl), unsubscribeUrl: c.unsubscribeUrl, accent: { fill: s.accent, text: s.text }, corners: corners(c) }
  const mail = c.signup
    ? mindlessKitEmail('welcome', brand, { lead: signupLead(c), rows: signupSteps(c).map((r) => ({ lead: '', ...r })), ctaLabel: 'Visit the site', quote: 'Thanks for joining the list.' })
    : mindlessKitEmail('inquiry', brand, { lead: messageLead(c), rows: youWrote(c), ctaLabel: 'Visit the site' })
  return { ...mail, subject: subjectOf(c) }
}

// Travel: its welcome is the trip group's, so a signup gets the kit's letter with neutral words; a message gets its inquiry.
const travel: KitAck = (c) => {
  const a = c.style.dials?.accent
  const accent = swatch(a, TRAVEL_ACCENTS)?.accent ?? (a && HEX6.test(a) ? a : null)
  const mode = c.style.dials?.register === 'night' ? ('night' as const) : ('day' as const)
  const brand = { name: c.spaceName, postalLine: PLATFORM_POSTAL_LINE, siteUrl: c.siteUrl, unsubscribeUrl: c.unsubscribeUrl, accent }
  const mail = c.signup
    ? travelKitEmail('letter', mode, brand, { ctaUrl: c.siteUrl, letter: { title: 'You are on the list.', paragraphs: [signupLead(c), 'Every email has a link to unsubscribe.'], ctaLabel: 'Visit the site' } })
    : travelKitEmail('inquiry', mode, brand, { ctaUrl: c.siteUrl, message: c.quote })
  return { ...mail, subject: subjectOf(c) }
}

const celestial: KitAck = (c) => {
  const s = swatch(c.style.dials?.accent, CELESTIAL_ACCENTS)
  const season = s && s.id !== 'gilt' ? (s.id as 'spring' | 'summer' | 'autumn' | 'winter') : undefined
  const brand = { name: c.spaceName, postalLine: PLATFORM_POSTAL_LINE, siteUrl: c.siteUrl, unsubscribeUrl: c.unsubscribeUrl }
  const mail = c.signup
    ? celestialKitEmail('welcome', brand, { title: 'You are on the list.', lead: signupLead(c), ctaUrl: c.siteUrl, ctaLabel: 'Visit the site', season })
    : celestialKitEmail('inquiry', brand, { lead: messageLead(c), quote: c.quote, season })
  return { ...mail, subject: subjectOf(c) }
}

const alloy: KitAck = (c) => {
  const metal = alloyMetal(c.style.dials?.accent)
  const brand = { name: c.spaceName, postalLine: PLATFORM_POSTAL_LINE, siteUrl: c.siteUrl, unsubscribeUrl: c.unsubscribeUrl }
  const mail = c.signup
    ? alloyKitEmail('welcome', metal, brand, { lead: signupLead(c), rows: [{ label: 'First', value: 'See what is on at the website.' }, { label: 'Next', value: `News from ${c.spaceName} comes to this address.` }, { label: 'Any time', value: 'Every email has a link to unsubscribe.' }], ctaLabel: 'Visit the site', ctaUrl: c.siteUrl })
    : alloyKitEmail('inquiry', metal, brand, { lead: messageLead(c), quote: c.quote ?? '' })
  return { ...mail, subject: subjectOf(c) }
}

// The four-letter kits (Designer, Network, Temple, Nocturne, Free Human and the house kits) share one frame: the welcome
// with three ways in on a signup, the note with the message quoted back on a message.
interface FourLetterBrand { spaceName: string; postalLine: string; siteUrl: string; siteLabel: string; unsubscribeUrl: string; manageUrl: string }
type NoteInput = { subject: string; title: string; em: string; lead: string; ctaLabel: string; ctaUrl: string; feature: { kicker: string; title: string; paragraphs?: string[]; ctaLabel: string; ctaUrl: string } }
type WelcomeInput = { lead?: string; ctaLabel: string; ctaUrl: string; steps: ReturnType<typeof signupSteps> }

function fourLetter<B extends FourLetterBrand>(extra: Omit<B, keyof FourLetterBrand>, note: (b: B, n: NoteInput) => KitAckMail, welcome: (b: B, w: WelcomeInput) => KitAckMail): KitAck {
  return (c) => {
    const brand = { ...extra, spaceName: c.spaceName, postalLine: PLATFORM_POSTAL_LINE, siteUrl: c.siteUrl, siteLabel: siteLabel(c.siteUrl), unsubscribeUrl: c.unsubscribeUrl, manageUrl: c.unsubscribeUrl } as B
    const mail = c.signup
      ? welcome(brand, { lead: signupLead(c), ctaLabel: 'Visit the site', ctaUrl: c.siteUrl, steps: signupSteps(c) })
      : note(brand, {
        subject: subjectOf(c), title: 'Thanks, we got', em: 'your message.', lead: messageLead(c), ctaLabel: 'Visit the site', ctaUrl: c.siteUrl,
        feature: { kicker: 'You wrote', title: 'Your message', paragraphs: c.quote ? [c.quote] : [], ctaLabel: 'Visit the site', ctaUrl: c.siteUrl },
      })
    return { ...mail, subject: subjectOf(c) }
  }
}

const house = (theme: HouseKitEmailTheme): KitAck => (c) => {
  const a = c.style.dials?.accent
  return fourLetter({ theme, ...(a && HEX6.test(a) ? { accent: a } : {}) }, houseKitNoteEmail, houseKitWelcomeEmail)(c)
}

/** Site theme id to its kit letter, for every theme with a letter builder that contact-ack-themed.ts does not already
 *  dress itself. Left out on purpose: `new-world` (its receipt is pinned to the platform note by contact-ack-themed.test.ts,
 *  so it waits on an owner call) and the themes with no letter builder (frequency, network, temple, daniel-tyack). */
export const KIT_CONTACT_ACKS: Readonly<Partial<Record<SiteThemeId, KitAck>>> = {
  services,
  cyberwitch,
  mindless,
  travel,
  celestial,
  alloy,
  designer: fourLetter({}, designerKitNoteEmail, designerKitWelcomeEmail),
  'network-kit': fourLetter({}, networkKitNoteEmail, networkKitWelcomeEmail),
  'temple-kit': fourLetter({}, templeKitNoteEmail, templeKitWelcomeEmail),
  midnight: fourLetter({}, nocturneKitNoteEmail, nocturneKitWelcomeEmail),
  'free-human': fourLetter({}, freeHumanNoteEmail, freeHumanWelcomeEmail),
  bold: house('bold'),
  wildheart: house('wildheart'),
  craftsman: house('craftsman'),
  'aiden-tyack': house('aiden-tyack'),
}
