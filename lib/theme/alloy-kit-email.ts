import { alloyMetalInks, type AlloyMetalId } from '@/lib/theme/alloy'

// ALLOY'S ELEVEN EMAILS (code id `alloy`, LIVE-4291): booking confirmation, reminder, welcome, review request, receipt,
// post, event, order, member, newsletter and inquiry, each in Night and Day and in the Space's metal (gold, silver or
// black gold). The study's letter: a masthead with a fine metal rule, the Cinzel capitals heading with one metal phrase, the
// inset facts box, the hairline list, the gilt plate button with its light edge and its own ink, the quote bar and the
// postal footer.
// PURE: no React, no Supabase, no Next, so the catalog, a test and a render script read it the same way.
//
// EMAIL-SAFE BY CONSTRUCTION: nested tables, inline styles and bgcolor attributes; every colour is a literal (a mail client
// cannot resolve a CSS variable). Day keeps the layout on parchment with the metal's deep ink. Cinzel and EB Garamond are
// named first and every stack ends in a system serif.
//
// GENERIC: the defaults are placeholder labels any Space replaces with its own facts; nothing here names a person, a
// product or a promise.

export const ALLOY_EMAIL_TYPES = ['booking-confirmation', 'reminder', 'welcome', 'review-request', 'receipt', 'post', 'event', 'order', 'member', 'newsletter', 'inquiry'] as const
type AlloyEmailType = (typeof ALLOY_EMAIL_TYPES)[number]
type AlloyEmailMode = 'night' | 'day'

const GROUND = {
  night: { page: '#0e0d12', card: '#18161e', inset: '#0e0d12', hair: '#353140', heading: '#f3eddf', body: '#ded7c6', muted: '#948c7e', scheme: 'dark' },
  day: { page: '#f4eee0', card: '#fffcf5', inset: '#f4eee0', hair: '#dcd0b6', heading: '#1a1520', body: '#2c2531', muted: '#655c67', scheme: 'light' },
} as const

const DISPLAY = "'Cinzel','Trajan Pro',Georgia,'Times New Roman',serif"
const BODY = "'EB Garamond',Garamond,Georgia,'Times New Roman',serif"

/** Who the email is from. */
export interface AlloyEmailBrand {
  name: string
  /** The footer: the postal line the law asks for, the Space's site and the unsubscribe link. */
  postalLine: string
  siteUrl: string
  unsubscribeUrl: string
}

interface Row { label: string; value: string }

/** The Space's own facts for a send. Every field is optional; the defaults are placeholder labels. */
interface AlloyEmailFacts {
  rows?: Row[]
  lead?: string
  quote?: string
  title?: { plain: string; metal: string }
  ctaUrl?: string
  ctaLabel?: string
}

interface Spec { label: string; kicker: string; plain: string; metal: string; lead: string; rows: Row[]; box: boolean; quote?: string; cta?: string }

function spec(type: AlloyEmailType, f: AlloyEmailFacts): Spec {
  const rows = (d: Row[]) => (f.rows?.length ? f.rows : d)
  switch (type) {
    case 'booking-confirmation': return { label: 'Booking confirmation', kicker: 'Booking', plain: 'You are', metal: 'booked.', lead: f.lead ?? 'Here is everything for your visit. Keep this email: it is how you change or cancel.', rows: rows([{ label: 'Service', value: 'Service name' }, { label: 'Length', value: 'Length' }, { label: 'Price', value: 'Price' }, { label: 'When', value: 'Day, date, time' }, { label: 'Where', value: 'Place or address' }]), box: true, cta: 'Change or Cancel' }
    case 'reminder': return { label: 'Reminder', kicker: 'Reminder', plain: 'See you', metal: 'soon.', lead: f.lead ?? 'A quick reminder of your booking.', rows: rows([{ label: 'When', value: 'Day, date, time' }, { label: 'Where', value: 'Place or address' }, { label: 'Bring', value: 'What to bring, even if it is nothing' }]), box: true, cta: 'Manage Booking' }
    case 'welcome': return { label: 'Welcome', kicker: 'Welcome', plain: 'Good to', metal: 'have you.', lead: f.lead ?? 'A hello line in your own words. Say what happens next.', rows: rows([{ label: 'First', value: 'A first step they can take today' }, { label: 'Next', value: 'A second step' }, { label: 'Then', value: 'A third step' }]), box: false, cta: 'Visit the Shop' }
    case 'review-request': return { label: 'Review request', kicker: 'Reviews', plain: 'How did', metal: 'it go?', lead: f.lead ?? 'You bought Item name on Day, date. Two sentences from you help the next person decide.', rows: [], box: false, cta: 'Leave a Review' }
    case 'receipt': return { label: 'Receipt', kicker: 'Receipt', plain: 'Your', metal: 'receipt.', lead: f.lead ?? 'Thank you. Here is what you paid for.', rows: rows([{ label: 'Item', value: 'Item name' }, { label: 'Price', value: '$00.00' }, { label: 'Total', value: '$00.00' }]), box: true, cta: 'View Receipt' }
    case 'post': return { label: 'Post', kicker: 'Library', plain: 'New to', metal: 'read.', lead: f.lead ?? 'A line on what is new this time.', rows: rows([{ label: 'Guide', value: 'Title of the post. One line about it.' }, { label: 'Video', value: 'Title of the post. One line about it.' }]), box: false, cta: 'Read' }
    case 'event': return { label: 'Event', kicker: 'Events', plain: 'Coming', metal: 'up.', lead: f.lead ?? 'The next dates on the calendar.', rows: rows([{ label: 'Day, date', value: 'Event title. Spots left.' }, { label: 'Day, date', value: 'Event title. Spots left.' }, { label: 'Day, date', value: 'Event title. Spots left.' }]), box: false, cta: 'Save a Spot' }
    case 'order': return { label: 'Order', kicker: 'Order', plain: 'Order', metal: 'received.', lead: f.lead ?? 'We have your order. Here is what is on its way.', rows: rows([{ label: 'Item', value: 'Item name, size, quantity' }, { label: 'Item', value: 'Item name, size, quantity' }, { label: 'Delivery', value: 'Shipping, pickup, a download link or a gift card code' }, { label: 'Total', value: '$00.00' }]), box: true, cta: 'View Order' }
    case 'member': return { label: 'Member', kicker: 'Membership', plain: 'You are', metal: 'in.', lead: f.lead ?? 'Your membership is active.', rows: rows([{ label: 'Plan', value: 'Plan name' }, { label: 'Price', value: '$00 / month' }, { label: 'Includes', value: 'What the plan includes, in a line' }]), box: true, cta: 'Manage Membership' }
    case 'newsletter': return { label: 'Newsletter', kicker: 'Newsletter', plain: f.title?.plain ?? 'A heading with', metal: f.title?.metal ?? 'one bright phrase.', lead: f.lead ?? 'The body of the letter. A few sentences in your own voice.', rows: rows([{ label: 'Story', value: 'A story title. One line about it.' }, { label: 'Story', value: 'A story title. One line about it.' }]), box: false, quote: f.quote ?? 'A short quote, if you have one.', cta: 'Visit the Shop' }
    case 'inquiry': return { label: 'Inquiry', kicker: 'Contact', plain: 'We got', metal: 'your message.', lead: f.lead ?? 'Name will reply within Time, usually sooner.', rows: [], box: false, quote: f.quote ?? 'The message they sent appears here, word for word.' }
  }
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const href = (u: string | undefined): string => (u && /^(https:\/\/|mailto:)/i.test(u) ? esc(u) : '#')

interface AlloyEmail { subject: string; html: string; text: string }

export function alloyKitEmail(type: AlloyEmailType, mode: AlloyEmailMode, metal: AlloyMetalId, brand: AlloyEmailBrand, facts: AlloyEmailFacts = {}): AlloyEmail {
  const sp = spec(type, facts)
  const G = GROUND[mode]
  const ink = alloyMetalInks(metal)
  const accent = mode === 'night' ? ink.night : ink.day
  const T = (inner: string, style = '', width = ' width="100%"') => `<table role="presentation"${width} cellpadding="0" cellspacing="0"${style ? ` style="${style}"` : ''}>${inner}</table>`
  const cell = (last: boolean) => `padding:12px 0;border-bottom:${last ? '0' : `1px solid ${G.hair}`};`
  const rowsHtml = sp.rows.map((r, i) => {
    const last = sp.box && i === sp.rows.length - 1
    return `<tr><td style="${cell(last)}font-family:${DISPLAY};font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:${accent};width:110px;vertical-align:top">${esc(r.label)}</td><td style="${cell(last)}font-family:${BODY};font-size:17px;line-height:1.4;color:${G.body}">${esc(r.value)}</td></tr>`
  }).join('')
  const factsHtml = !sp.rows.length ? ''
    : sp.box
      ? `<tr><td style="padding:16px 32px 0">${T(`<tr><td style="padding:4px 18px">${T(rowsHtml)}</td></tr>`, `background:${G.inset};border:1px solid ${G.hair};border-radius:3px`)}</td></tr>`
      : `<tr><td style="padding:12px 32px 0">${T(rowsHtml, `border-top:1px solid ${G.hair}`)}</td></tr>`
  const quote = sp.quote ? `<tr><td style="padding:20px 32px 0">${T(`<tr><td style="padding:4px 0 4px 16px;border-left:3px solid ${accent};font-family:${BODY};font-size:19px;line-height:1.4;font-weight:300;color:${G.heading}">${esc(sp.quote)}</td></tr>`)}</td></tr>` : ''
  const label = facts.ctaLabel ?? sp.cta
  const button = label ? `<tr><td style="padding:28px 32px 0">${T(`<tr><td bgcolor="${ink.plate}" style="background:${ink.plate};background-image:${ink.plateGradient};border:1px solid ${ink.edge};border-radius:2px"><a href="${href(facts.ctaUrl ?? brand.siteUrl)}" style="display:inline-block;padding:14px 28px;font-family:${DISPLAY};font-size:17px;letter-spacing:.14em;text-transform:uppercase;text-decoration:none;color:${ink.on}">${esc(label)}</a></td></tr>`, '', '')}</td></tr>` : ''
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="${G.scheme}"><title>${esc(sp.label)}</title></head><body style="margin:0;padding:0;background:${G.page}">${T(`<tr><td align="center" style="padding:24px 12px">${T(
    `<tr><td style="padding:20px 32px;border-bottom:1px solid ${accent}">${T(`<tr><td style="font-family:${DISPLAY};font-size:16px;font-weight:bold;letter-spacing:.12em;text-transform:uppercase;color:${G.heading}">${esc(brand.name)}</td><td align="right" style="font-family:${DISPLAY};font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:${G.muted}">${esc(sp.kicker)}</td></tr>`)}</td></tr>` +
    `<tr><td style="padding:36px 32px 8px"><h1 style="margin:0;font-family:${DISPLAY};font-size:36px;line-height:1.14;font-weight:bold;letter-spacing:.04em;text-transform:uppercase;color:${G.heading}">${esc(sp.plain)} <span style="color:${accent}">${esc(sp.metal)}</span></h1><p style="margin:16px 0 0;font-family:${BODY};font-size:18px;line-height:1.45;color:${G.body}">${esc(sp.lead)}</p></td></tr>` +
    factsHtml + quote + button +
    `<tr><td style="padding:36px 32px 28px">${T(`<tr><td style="padding-top:18px;font-family:${BODY};font-size:13px;line-height:1.5;color:${G.muted}">${esc(brand.name)} · ${esc(brand.postalLine)}<br><a href="${href(brand.siteUrl)}" style="color:${accent}">Visit the site</a> &nbsp;·&nbsp; <a href="${href(brand.unsubscribeUrl)}" style="color:${accent}">Unsubscribe</a></td></tr>`, `border-top:1px solid ${G.hair}`)}</td></tr>`,
    `width:100%;max-width:600px;background:${G.card};border:1px solid ${G.hair};border-radius:4px`, ' width="600"')}</td></tr>`, `background:${G.page}`)}</body></html>`
  const text = [
    `${sp.plain} ${sp.metal}`,
    sp.lead,
    ...sp.rows.map((r) => `${r.label}: ${r.value}`),
    sp.quote ? `"${sp.quote}"` : '',
    label ? `${label}: ${facts.ctaUrl ?? brand.siteUrl}` : '',
    `${brand.name} · ${brand.postalLine}`,
    `Unsubscribe: ${brand.unsubscribeUrl}`,
  ].filter(Boolean).join('\n\n')
  return { subject: `${sp.plain} ${sp.metal}`.replace(/\.$/, ''), html, text }
}
