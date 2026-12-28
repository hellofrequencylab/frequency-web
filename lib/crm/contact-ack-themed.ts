import type { EmailPayload } from '@/lib/email'
import { PLATFORM_POSTAL_LINE } from '@/lib/email-studio/postal'
import { copperArmoryKitEmail } from '@/lib/theme/copper-armory-kit-email'
import { meldKitEmail } from '@/lib/theme/meld-kit-email'
import { coworkKitEmail } from '@/lib/theme/cowork-kit-email'
import { hofKitEmail } from '@/lib/theme/hearts-on-fire-kit-email'
import { celestialTableKitEmail } from '@/lib/theme/celestial-table-kit-email'
import { shearKitEmail } from '@/lib/theme/shear-kit-email'
import { boutiqueKitEmail } from '@/lib/theme/boutique-kit-email'
import { houseKitNoteEmail, houseKitWelcomeEmail } from '@/lib/theme/house-kit-email'
import { mayWearTheme, readSiteStyle } from '@/lib/theme/site-style'
import { KIT_CONTACT_ACKS } from './contact-ack-kits'

// THE CONTACT RECEIPT IN A PRIVATE THEME'S OWN LETTER (LIVE-3295). A visitor who writes in, or joins the list, through a
// website form gets a receipt (lib/crm/contact-ack-io.ts). For the two private kits whose owners have a full letter set,
// Conscious Copper Armory (lib/theme/copper-armory-kit-email.ts) and Jack Up the Vibe (lib/theme/house-kit-email.ts), that
// receipt now wears the kit's own letter instead of the platform note: same facts, same rate limit, same suppression.
// Since LIVE-4897 every other theme with a letter builder joins through ./contact-ack-kits.ts; the rest keep buildContactAckEmail. PURE: the caller passes the Space's preferences and the links.
//
// WORDS: the kit's own labels plus the owner's own lines from their website kit (the four steps on Copper's site, the
// first-session steps on Jack's). Nothing here promises a reply time.

interface ThemedAckInput {
  to: string
  slug: string
  spaceName: string
  preferences: unknown
  visitorName: string | null
  /** What the visitor wrote, quoted back on a message receipt. */
  message: string | null
  signup: boolean
  /** The Space's website, else its Space page. */
  siteUrl: string
  unsubscribeUrl: string
}

const clip = (s: string, max: number) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t }

/** The receipt in the Space's private kit letter, or null when the Space wears no kit with one. */
export function themedContactAck(input: ThemedAckInput): EmailPayload | null {
  const style = readSiteStyle(input.preferences)
  const first = clip(input.visitorName ?? '', 60).split(' ')[0] ?? ''
  const hi = first ? `Hi ${first}. ` : ''
  const quote = input.message ? clip(input.message, 600) : undefined

  if (style.theme === 'copper-armory' && mayWearTheme('copper-armory', input.slug)) {
    const mode = style.dials?.register === 'day' ? 'day' : 'night'
    const brand = { name: input.spaceName, postalLine: PLATFORM_POSTAL_LINE, siteUrl: input.siteUrl, unsubscribeUrl: input.unsubscribeUrl }
    const mail = input.signup
      ? copperArmoryKitEmail('welcome', mode, brand, {
        lead: `${hi}You are on the list. Small batches drop on Fridays, and the list hears first.`,
        rows: [
          { label: 'First', value: 'Pick your hardware from the Armory.' },
          { label: 'Next', value: 'Send a measurement in inches, or get measured at a pop-up.' },
          { label: 'Then', value: 'We forge it by hand, to your fit, and stand behind it for life.' },
        ],
        ctaLabel: 'Explore the Armory',
        ctaUrl: input.siteUrl,
      })
      : copperArmoryKitEmail('inquiry', mode, brand, { lead: `${hi}Your message reached the forge. A smith will write back to you by email.`, quote })
    return { to: input.to, subject: input.signup ? `You are on the ${input.spaceName} list` : `Thanks for writing to ${input.spaceName}`, html: mail.html, text: mail.text }
  }

  // Meld (LIVE-3385): the export's Welcome on a signup, its Inquiry on a message.
  if (style.theme === 'meld' && mayWearTheme('meld', input.slug)) {
    const brand = { name: input.spaceName, postalLine: PLATFORM_POSTAL_LINE, siteUrl: input.siteUrl, unsubscribeUrl: input.unsubscribeUrl }
    const mail = input.signup
      ? meldKitEmail('welcome', brand, { lead: `${hi}You just joined a free, local movement of business owners who meet on purpose. Here’s the one thing to do first: find your Circle.`, ctaUrl: input.siteUrl.includes('/spaces/') ? input.siteUrl : `${input.siteUrl.replace(/\/$/, '')}/find` })
      : meldKitEmail('inquiry', brand, { lead: `${hi}A person reads every note and writes back by email.`, quote })
    return { to: input.to, subject: input.signup ? `Welcome to ${input.spaceName}` : `Thanks for writing to ${input.spaceName}`, html: mail.html, text: mail.text }
  }

  // Co-Work (LIVE-4285): Meld's Welcome and Inquiry with the Space's name as the masthead.
  if (style.theme === 'cowork' && mayWearTheme('cowork', input.slug)) {
    const brand = { name: input.spaceName, postalLine: PLATFORM_POSTAL_LINE, siteUrl: input.siteUrl, unsubscribeUrl: input.unsubscribeUrl }
    const mail = input.signup
      ? coworkKitEmail('welcome', brand, { lead: `${hi}You just joined people who make things and meet on purpose to work side by side. Here’s the one thing to do first: find your table.`, ctaUrl: input.siteUrl.includes('/spaces/') ? input.siteUrl : `${input.siteUrl.replace(/\/$/, '')}/find` })
      : coworkKitEmail('inquiry', brand, { lead: `${hi}A person reads every note and writes back by email.`, quote })
    return { to: input.to, subject: input.signup ? `Welcome to ${input.spaceName}` : `Thanks for writing to ${input.spaceName}`, html: mail.html, text: mail.text }
  }

  // Hearts on Fire: the export's Welcome on a signup, its Inquiry on a message.
  if (style.theme === 'hearts-on-fire' && mayWearTheme('hearts-on-fire', input.slug)) {
    const brand = { name: input.spaceName, postalLine: PLATFORM_POSTAL_LINE, siteUrl: input.siteUrl, unsubscribeUrl: input.unsubscribeUrl }
    const mail = input.signup
      ? hofKitEmail('welcome', brand, { lead: `${hi}Three ways to start, in the order most men take them.`, ctaUrl: input.siteUrl })
      : hofKitEmail('inquiry', brand, { lead: `${hi}Here is what you sent. A host answers by email.`, quote })
    return { to: input.to, subject: mail.subject, html: mail.html, text: mail.text }
  }

  // The Celestial Table: the export's Welcome on a signup, its Inquiry on a message.
  if (style.theme === 'celestial-table' && mayWearTheme('celestial-table', input.slug)) {
    const brand = { name: input.spaceName, postalLine: PLATFORM_POSTAL_LINE, siteUrl: input.siteUrl, unsubscribeUrl: input.unsubscribeUrl }
    const mail = input.signup
      ? celestialTableKitEmail('welcome', brand, { lead: `${hi}Twelve feasts a year, the same small table. Here is how the next one works.`, ctaUrl: input.siteUrl.includes('/spaces/') ? input.siteUrl : `${input.siteUrl.replace(/\/$/, '')}/feast` })
      : celestialTableKitEmail('inquiry', brand, { lead: `${hi}A host replies within a few days.`, quote })
    return { to: input.to, subject: input.signup ? `Welcome to ${input.spaceName}` : `Thanks for writing to ${input.spaceName}`, html: mail.html, text: mail.text }
  }

  // Shear: the design system's Welcome on a signup, its Inquiry on a message (the message quoted back).
  if (style.theme === 'shear' && mayWearTheme('shear', input.slug)) {
    const brand = { name: input.spaceName, postalLine: PLATFORM_POSTAL_LINE, siteUrl: input.siteUrl, unsubscribeUrl: input.unsubscribeUrl }
    const mail = input.signup
      ? shearKitEmail('welcome', brand, { lead: `${hi}Here is how to book, what to expect on your first visit, and where to find us.` })
      : shearKitEmail('inquiry', brand, { lead: `${hi}Someone from the studio will write back within a day. Here is what you sent.`, quote })
    return { to: input.to, subject: input.signup ? `Welcome to ${input.spaceName}` : `Thanks for writing to ${input.spaceName}`, html: mail.html, text: mail.text }
  }

  // Boutique (Shear's public twin, LIVE-4281): the same Welcome and Inquiry, with the Space's name as the wordmark.
  if (style.theme === 'boutique' && mayWearTheme('boutique', input.slug)) {
    const brand = { name: input.spaceName, postalLine: PLATFORM_POSTAL_LINE, siteUrl: input.siteUrl, unsubscribeUrl: input.unsubscribeUrl }
    const mail = input.signup
      ? boutiqueKitEmail('welcome', brand, { lead: `${hi}Here is how to book, what to expect on your first visit, and where to find us.` })
      : boutiqueKitEmail('inquiry', brand, { lead: `${hi}Someone from the studio will write back within a day. Here is what you sent.`, quote })
    return { to: input.to, subject: input.signup ? `Welcome to ${input.spaceName}` : `Thanks for writing to ${input.spaceName}`, html: mail.html, text: mail.text }
  }

  if (style.theme === 'jack-up-the-vibe' && mayWearTheme('jack-up-the-vibe', input.slug)) {
    const brand = {
      theme: 'jack-up-the-vibe' as const, spaceName: input.spaceName, postalLine: PLATFORM_POSTAL_LINE,
      siteUrl: input.siteUrl, siteLabel: input.siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, ''),
      unsubscribeUrl: input.unsubscribeUrl, manageUrl: input.unsubscribeUrl,
    }
    const mail = input.signup
      ? houseKitWelcomeEmail(brand, {
        lead: `${hi}You are on the list. You will hear from me when something opens up.`,
        ctaLabel: 'Visit the site',
        ctaUrl: input.siteUrl,
        steps: [
          { title: 'We start with you', sub: 'Your comfort and your consent come first.' },
          { title: 'You rest', sub: 'Sound and touch, only where it suits you.' },
          { title: 'You decide', sub: 'You decide what comes next.' },
        ],
      })
      : houseKitNoteEmail(brand, {
        subject: `Thanks for writing to ${input.spaceName}`,
        title: 'Thanks, I got',
        em: 'your message.',
        lead: `${hi}I will write back to you by email. There is nothing you need to do in the meantime.`,
        ctaLabel: 'Visit the site',
        ctaUrl: input.siteUrl,
        feature: { kicker: 'You wrote', title: 'Your message', paragraphs: quote ? [quote] : [], ctaLabel: 'Visit the site', ctaUrl: input.siteUrl },
      })
    return { to: input.to, subject: mail.subject, html: mail.html, text: mail.text }
  }

  // Every other theme with a letter builder (LIVE-4897): the per-theme map in ./contact-ack-kits.ts. A private theme there
  // still has to be the Space's own.
  const kit = KIT_CONTACT_ACKS[style.theme]
  if (kit && mayWearTheme(style.theme, input.slug)) {
    const mail = kit({ style, spaceName: input.spaceName, hi, quote, signup: input.signup, siteUrl: input.siteUrl, unsubscribeUrl: input.unsubscribeUrl })
    return { to: input.to, subject: mail.subject, html: mail.html, text: mail.text }
  }

  return null
}

/** Every site theme whose website contact receipt wears its own letter: the branches above plus the map. */
export const THEMED_ACK_THEMES: readonly string[] = [
  'copper-armory', 'meld', 'cowork', 'hearts-on-fire', 'celestial-table', 'shear', 'boutique', 'jack-up-the-vibe',
  ...Object.keys(KIT_CONTACT_ACKS),
]
