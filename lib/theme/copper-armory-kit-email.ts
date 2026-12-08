// THE CONSCIOUS COPPER ARMORY THEME'S ELEVEN EMAILS (code id `copper-armory`, LIVE-3172): booking confirmation, reminder,
// welcome, review request, receipt, post, event, order, member, newsletter and inquiry, each in Night and Day. Built line for
// line from the Claude Design export's theme-kit/email/*.html: the same masthead with a copper rule, the Oswald caps heading
// with one copper phrase, the inset facts box, the hairline list, the copper-plate button with its light edge and dark ink,
// the quote bar and the postal footer. PURE: no React, no Supabase, no Next, so the catalog, a test and a render script read
// it the same way.
//
// EMAIL-SAFE BY CONSTRUCTION: nested tables, inline styles and bgcolor attributes; every colour is a literal (a mail client
// cannot resolve a CSS variable). Day is the export's own swap: the same layout on the logo's navy and paper, the copper plate
// unchanged. Oswald and Roboto Condensed are named first and every stack ends in Arial.
//
// THEME FENCE: a private theme. Its letters belong to the consciouscopperarmory Space and reach it through the catalog and
// the email senders only. VOICE: the owner's facts are theirs; the words this file adds are the design's own labels.

export const COPPER_ARMORY_EMAIL_TYPES = ['booking-confirmation', 'reminder', 'welcome', 'review-request', 'receipt', 'post', 'event', 'order', 'member', 'newsletter', 'inquiry'] as const
type CopperArmoryEmailType = (typeof COPPER_ARMORY_EMAIL_TYPES)[number]
type CopperArmoryEmailMode = 'night' | 'day'

/** The two registers, from theme-kit/tokens.json `email.night` and `email.day`. */
const PALETTE = {
  night: { page: '#14110e', card: '#1e1b17', inset: '#14110e', hair: '#3a332c', accent: '#d08f6c', heading: '#f3e8d4', body: '#e6d8bf', muted: '#9d917f', scheme: 'dark' },
  day: { page: '#f4f4f5', card: '#ffffff', inset: '#f4f4f5', hair: '#d9d9dc', accent: '#ad4b19', heading: '#0c1a45', body: '#1c2b5c', muted: '#596185', scheme: 'light' },
} as const
/** The copper plate: the same in both registers. */
const PLATE = { fill: '#c98663', edge: '#f0c4a9', ink: '#1b1512' }

const DISPLAY = "'Oswald','Arial Narrow',Arial,sans-serif"
const BODY = "'Roboto Condensed','Arial Narrow',Arial,sans-serif"

/** Who the email is from. */
export interface CopperArmoryEmailBrand {
  name: string
  /** The footer: the postal line the law asks for, the Space's site and the unsubscribe link. */
  postalLine: string
  siteUrl: string
  unsubscribeUrl: string
}

interface Row { label: string; value: string }

/** The Space's own facts for a send. Every field is optional; the defaults are the design's own placeholder words. */
interface CopperArmoryEmailFacts {
  /** Labelled rows for the facts box or the list (service, when, items, stories, steps, dates). */
  rows?: Row[]
  /** The intro line under the heading. */
  lead?: string
  /** The newsletter's or inquiry's quote bar (the inquiry carries the visitor's own message here). */
  quote?: string
  /** The newsletter heading, split into its plain words and its copper phrase. */
  title?: { plain: string; copper: string }
  ctaUrl?: string
  ctaLabel?: string
}

interface Spec { label: string; kicker: string; plain: string; copper: string; lead: string; rows: Row[]; box: boolean; quote?: string; cta?: string }

function spec(type: CopperArmoryEmailType, f: CopperArmoryEmailFacts): Spec {
  const rows = (d: Row[]) => (f.rows?.length ? f.rows : d)
  switch (type) {
    case 'booking-confirmation': return { label: 'Booking confirmation', kicker: 'Booking', plain: 'You are', copper: 'booked.', lead: f.lead ?? 'Here is everything for your visit. Keep this email: it is how you change or cancel.', rows: rows([{ label: 'Service', value: 'Service name' }, { label: 'Length', value: 'Length' }, { label: 'Price', value: 'Price' }, { label: 'When', value: 'Day, date, time' }, { label: 'Where', value: 'Place or address' }]), box: true, cta: 'Change or Cancel' }
    case 'reminder': return { label: 'Reminder', kicker: 'Reminder', plain: 'See you', copper: 'tomorrow.', lead: f.lead ?? 'A quick reminder of your booking.', rows: rows([{ label: 'When', value: 'Day, date, time' }, { label: 'Where', value: 'Place or address' }, { label: 'Bring', value: 'What to bring, even if it is nothing' }]), box: true, cta: 'Manage Booking' }
    case 'welcome': return { label: 'Welcome', kicker: 'Welcome', plain: 'Good to', copper: 'have you.', lead: f.lead ?? 'A hello line in your own words. Say what happens next.', rows: rows([{ label: 'First', value: 'A first step they can take today' }, { label: 'Next', value: 'A second step' }, { label: 'Then', value: 'A third step' }]), box: false, cta: 'Book or Visit' }
    case 'review-request': return { label: 'Review request', kicker: 'Reviews', plain: 'How did', copper: 'it sit?', lead: f.lead ?? 'You visited us for Service name on Day, date. Two sentences from you help the next person decide.', rows: [], box: false, cta: 'Leave a Review' }
    case 'receipt': return { label: 'Receipt', kicker: 'Receipt', plain: 'Your', copper: 'receipt.', lead: f.lead ?? 'Thank you. Here is what you paid for.', rows: rows([{ label: 'Item', value: 'Item name' }, { label: 'Price', value: '$00.00' }, { label: 'Total', value: '$00.00' }]), box: true, cta: 'View Receipt' }
    case 'post': return { label: 'Post', kicker: 'Library', plain: 'New to', copper: 'read.', lead: f.lead ?? 'A line on what is new this time.', rows: rows([{ label: 'Guide', value: 'Title of the post. One line about it.' }, { label: 'Recording', value: 'Title of the post. One line about it.' }]), box: false, cta: 'Read' }
    case 'event': return { label: 'Event', kicker: 'Events', plain: 'Coming', copper: 'up.', lead: f.lead ?? 'The next dates on the calendar.', rows: rows([{ label: 'Day, date', value: 'Event title. Spots left.' }, { label: 'Day, date', value: 'Event title. Spots left.' }, { label: 'Day, date', value: 'Event title. Spots left.' }]), box: false, cta: 'Save a Spot' }
    case 'order': return { label: 'Order', kicker: 'Order', plain: 'Order', copper: 'received.', lead: f.lead ?? 'We have your order. Here is what is on its way.', rows: rows([{ label: 'Item', value: 'Item name, size, quantity' }, { label: 'Item', value: 'Item name, size, quantity' }, { label: 'Delivery', value: 'Shipping, pickup, a download link or a gift card code' }, { label: 'Total', value: '$00.00' }]), box: true, cta: 'View Order' }
    case 'member': return { label: 'Member', kicker: 'Membership', plain: 'You are', copper: 'in.', lead: f.lead ?? 'Your membership is active.', rows: rows([{ label: 'Plan', value: 'Plan name' }, { label: 'Price', value: '$00 / month' }, { label: 'Includes', value: 'What the plan includes, in a line' }]), box: true, cta: 'Manage Membership' }
    case 'newsletter': return { label: 'Newsletter', kicker: 'Newsletter', plain: f.title?.plain ?? 'A heading with', copper: f.title?.copper ?? 'one soft phrase.', lead: f.lead ?? 'The body of the letter. A few sentences in your own voice.', rows: rows([{ label: 'Story', value: 'A story title. One line about it.' }, { label: 'Story', value: 'A story title. One line about it.' }]), box: false, quote: f.quote ?? 'A short quote, if you have one.', cta: 'Book' }
    case 'inquiry': return { label: 'Inquiry', kicker: 'Contact', plain: 'We got', copper: 'your message.', lead: f.lead ?? 'Name will reply within Time, usually sooner.', rows: [], box: false, quote: f.quote ?? 'The message they sent appears here, word for word.' }
  }
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const href = (u: string | undefined): string => (u && /^(https:\/\/|mailto:)/i.test(u) ? esc(u) : '#')

interface CopperArmoryEmail { subject: string; html: string; text: string }

export function copperArmoryKitEmail(type: CopperArmoryEmailType, mode: CopperArmoryEmailMode, brand: CopperArmoryEmailBrand, facts: CopperArmoryEmailFacts = {}): CopperArmoryEmail {
  const sp = spec(type, facts)
  const P = PALETTE[mode]
  const T = (inner: string, style = '', width = ' width="100%"') => `<table role="presentation"${width} cellpadding="0" cellspacing="0"${style ? ` style="${style}"` : ''}>${inner}</table>`
  const cell = (last: boolean) => `padding:12px 0;border-bottom:${last ? '0' : `1px solid ${P.hair}`};`
  const rowsHtml = sp.rows.map((r, i) => {
    const last = sp.box && i === sp.rows.length - 1
    return `<tr><td style="${cell(last)}font-family:${DISPLAY};font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:${P.accent};width:110px;vertical-align:top">${esc(r.label)}</td><td style="${cell(last)}font-family:${BODY};font-size:17px;line-height:1.4;color:${P.body}">${esc(r.value)}</td></tr>`
  }).join('')
  const factsHtml = !sp.rows.length ? ''
    : sp.box
      ? `<tr><td style="padding:16px 32px 0">${T(`<tr><td style="padding:4px 18px">${T(rowsHtml)}</td></tr>`, `background:${P.inset};border:1px solid ${P.hair};border-radius:7px`)}</td></tr>`
      : `<tr><td style="padding:12px 32px 0">${T(rowsHtml, `border-top:1px solid ${P.hair}`)}</td></tr>`
  const quote = sp.quote ? `<tr><td style="padding:20px 32px 0">${T(`<tr><td style="padding:4px 0 4px 16px;border-left:3px solid ${P.accent};font-family:${BODY};font-size:19px;line-height:1.4;font-weight:300;color:${P.heading}">${esc(sp.quote)}</td></tr>`)}</td></tr>` : ''
  const label = facts.ctaLabel ?? sp.cta
  const button = label ? `<tr><td style="padding:28px 32px 0">${T(`<tr><td bgcolor="${PLATE.fill}" style="background:${PLATE.fill};border:1px solid ${PLATE.edge};border-radius:5px"><a href="${href(facts.ctaUrl ?? brand.siteUrl)}" style="display:inline-block;padding:14px 28px;font-family:${DISPLAY};font-size:20px;letter-spacing:.03em;text-transform:uppercase;text-decoration:none;color:${PLATE.ink}">${esc(label)}</a></td></tr>`, '', '')}</td></tr>` : ''
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="${P.scheme}"><title>${esc(sp.label)}</title></head><body style="margin:0;padding:0;background:${P.page}">${T(`<tr><td align="center" style="padding:24px 12px">${T(
    `<tr><td style="padding:20px 32px;border-bottom:2px solid ${P.accent}">${T(`<tr><td style="font-family:${DISPLAY};font-size:18px;font-weight:bold;letter-spacing:.03em;text-transform:uppercase;color:${P.heading}">${esc(brand.name)}</td><td align="right" style="font-family:${DISPLAY};font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:${P.muted}">${esc(sp.kicker)}</td></tr>`)}</td></tr>` +
    `<tr><td style="padding:36px 32px 8px"><h1 style="margin:0;font-family:${DISPLAY};font-size:40px;line-height:1.08;font-weight:bold;letter-spacing:.01em;text-transform:uppercase;color:${P.heading}">${esc(sp.plain)} <span style="color:${P.accent}">${esc(sp.copper)}</span></h1><p style="margin:16px 0 0;font-family:${BODY};font-size:18px;line-height:1.45;color:${P.body}">${esc(sp.lead)}</p></td></tr>` +
    factsHtml + quote + button +
    `<tr><td style="padding:36px 32px 28px">${T(`<tr><td style="padding-top:18px;font-family:${BODY};font-size:13px;line-height:1.5;color:${P.muted}">${esc(brand.name)} · ${esc(brand.postalLine)}<br><a href="${href(brand.siteUrl)}" style="color:${P.accent}">Visit the site</a> &nbsp;·&nbsp; <a href="${href(brand.unsubscribeUrl)}" style="color:${P.accent}">Unsubscribe</a></td></tr>`, `border-top:1px solid ${P.hair}`)}</td></tr>`,
    `width:100%;max-width:600px;background:${P.card};border:1px solid ${P.hair};border-radius:10px`, ' width="600"')}</td></tr>`, `background:${P.page}`)}</body></html>`
  const text = [
    `${sp.plain} ${sp.copper}`,
    sp.lead,
    ...sp.rows.map((r) => `${r.label}: ${r.value}`),
    sp.quote ? `"${sp.quote}"` : '',
    label ? `${label}: ${facts.ctaUrl ?? brand.siteUrl}` : '',
    `${brand.name} · ${brand.postalLine}`,
    `Unsubscribe: ${brand.unsubscribeUrl}`,
  ].filter(Boolean).join('\n\n')
  return { subject: `${sp.plain} ${sp.copper}`.replace(/\.$/, ''), html, text }
}
