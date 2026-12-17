import { alloyMetalInks, type AlloyMetalId } from '@/lib/theme/alloy'

// ALLOY'S ELEVEN EMAILS (code id `alloy`, LIVE-4291, redrawn at the forge for LIVE-4490): booking confirmation, reminder, welcome,
// review request, receipt, post, event, order, member, newsletter and inquiry, in the Space's metal (gold, silver, black gold or
// rose gold). Dark only, like the theme. The letter: the Space's name struck in metal on an iron band, a centred title in the
// title face, a small stone between two rules, hairline facts, one metal plate and the postal footer.
// PURE: no React, no Supabase, no Next, so the catalog, a test and a render script read it the same way.
//
// EMAIL-SAFE BY CONSTRUCTION: nested tables, inline styles and bgcolor attributes; every colour is a literal (a mail client
// cannot resolve a CSS variable). Cinzel and Spectral are named first and every stack ends in a system serif.
//
// GENERIC: the defaults are placeholder labels any Space replaces with its own facts; nothing here names a person, a
// product or a promise.

export const ALLOY_EMAIL_TYPES = ['booking-confirmation', 'reminder', 'welcome', 'review-request', 'receipt', 'post', 'event', 'order', 'member', 'newsletter', 'inquiry'] as const
type AlloyEmailType = (typeof ALLOY_EMAIL_TYPES)[number]

const TITLE = "'Cinzel Decorative','Cinzel',Georgia,'Times New Roman',serif"
const DISPLAY = "'Cinzel',Georgia,'Times New Roman',serif"
const BODY = "'Spectral',Georgia,'Times New Roman',serif"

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
  title?: string
  ctaUrl?: string
  ctaLabel?: string
}

interface Spec { label: string; kicker: string; title: string; lead: string; rows: Row[]; box: boolean; quote?: string; cta?: string }

function spec(type: AlloyEmailType, f: AlloyEmailFacts): Spec {
  const rows = (d: Row[]) => (f.rows?.length ? f.rows : d)
  switch (type) {
    case 'booking-confirmation': return { label: 'Booking confirmation', kicker: 'Booking', title: 'You are booked.', lead: f.lead ?? 'Here is everything for your visit. Keep this email: it is how you change or cancel.', rows: rows([{ label: 'Service', value: 'Service name' }, { label: 'Length', value: 'Length' }, { label: 'Price', value: 'Price' }, { label: 'When', value: 'Day, date, time' }, { label: 'Where', value: 'Place or address' }]), box: true, cta: 'Change or Cancel' }
    case 'reminder': return { label: 'Reminder', kicker: 'Reminder', title: 'See you soon.', lead: f.lead ?? 'A quick reminder of your booking.', rows: rows([{ label: 'When', value: 'Day, date, time' }, { label: 'Where', value: 'Place or address' }, { label: 'Bring', value: 'What to bring, even if it is nothing' }]), box: true, cta: 'Manage Booking' }
    case 'welcome': return { label: 'Welcome', kicker: 'Welcome', title: 'Good to have you.', lead: f.lead ?? 'A hello line in your own words. Say what happens next.', rows: rows([{ label: 'First', value: 'A first step they can take today' }, { label: 'Next', value: 'A second step' }, { label: 'Then', value: 'A third step' }]), box: false, cta: 'Visit the Shop' }
    case 'review-request': return { label: 'Review request', kicker: 'Reviews', title: 'How did it turn out?', lead: f.lead ?? 'You bought Item name on Day, date. Two sentences from you help the next person decide.', rows: [], box: false, cta: 'Leave a Review' }
    case 'receipt': return { label: 'Receipt', kicker: 'Receipt', title: 'Your receipt.', lead: f.lead ?? 'Thank you. Here is what you paid for.', rows: rows([{ label: 'Item', value: 'Item name' }, { label: 'Price', value: '$00.00' }, { label: 'Total', value: '$00.00' }]), box: true, cta: 'View Receipt' }
    case 'post': return { label: 'Post', kicker: 'Library', title: 'New to read.', lead: f.lead ?? 'A line on what is new this time.', rows: rows([{ label: 'Guide', value: 'Title of the post. One line about it.' }, { label: 'Video', value: 'Title of the post. One line about it.' }]), box: false, cta: 'Read' }
    case 'event': return { label: 'Event', kicker: 'Events', title: 'Coming up.', lead: f.lead ?? 'The next dates on the calendar.', rows: rows([{ label: 'Day, date', value: 'Event title. Spots left.' }, { label: 'Day, date', value: 'Event title. Spots left.' }, { label: 'Day, date', value: 'Event title. Spots left.' }]), box: false, cta: 'Save a Spot' }
    case 'order': return { label: 'Order', kicker: 'Order', title: 'Order received.', lead: f.lead ?? 'We have your order. Here is what is on its way.', rows: rows([{ label: 'Item', value: 'Item name, quantity' }, { label: 'Item', value: 'Item name, quantity' }, { label: 'Delivery', value: 'Shipping, pickup, a download link or a gift card code' }, { label: 'Total', value: '$00.00' }]), box: true, cta: 'View Order' }
    case 'member': return { label: 'Member', kicker: 'Membership', title: 'You are in.', lead: f.lead ?? 'Your membership is active.', rows: rows([{ label: 'Plan', value: 'Plan name' }, { label: 'Price', value: '$00 / month' }, { label: 'Includes', value: 'What the plan includes, in a line' }]), box: true, cta: 'Manage Membership' }
    case 'newsletter': return { label: 'Newsletter', kicker: 'Newsletter', title: f.title ?? 'A short heading.', lead: f.lead ?? 'The body of the letter. A few sentences in your own voice.', rows: rows([{ label: 'Story', value: 'A story title. One line about it.' }, { label: 'Story', value: 'A story title. One line about it.' }]), box: false, quote: f.quote ?? 'A short quote, if you have one.', cta: 'Visit the Shop' }
    case 'inquiry': return { label: 'Inquiry', kicker: 'Contact', title: 'We got your message.', lead: f.lead ?? 'Name will reply within Time, usually sooner.', rows: [], box: false, quote: f.quote ?? 'The message they sent appears here, word for word.' }
  }
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const href = (u: string | undefined): string => (u && /^(https:\/\/|mailto:)/i.test(u) ? esc(u) : '#')

interface AlloyEmail { subject: string; html: string; text: string }

export function alloyKitEmail(type: AlloyEmailType, metal: AlloyMetalId, brand: AlloyEmailBrand, facts: AlloyEmailFacts = {}): AlloyEmail {
  const sp = spec(type, facts)
  const { forge, bone, ink, bright, line, plate, on, plateGradient } = alloyMetalInks(metal)
  const page = forge[1], band = forge[2], card = forge[3], hair = forge[5]
  const T = (inner: string, style = '', width = ' width="100%"') => `<table role="presentation"${width} cellpadding="0" cellspacing="0"${style ? ` style="${style}"` : ''}>${inner}</table>`
  const rowsHtml = sp.rows.map((r, i) => {
    const cell = `padding:12px 0;border-bottom:${sp.box && i === sp.rows.length - 1 ? '0' : `1px solid ${hair}`};`
    return `<tr><td style="${cell}font-family:${DISPLAY};font-size:13px;letter-spacing:.02em;color:${ink};width:110px;vertical-align:top">${esc(r.label)}</td><td style="${cell}font-family:${BODY};font-size:17px;line-height:1.4;color:${bone[1]}">${esc(r.value)}</td></tr>`
  }).join('')
  const factsHtml = sp.rows.length ? `<tr><td style="padding:16px 32px 0">${T(rowsHtml, `border-top:1px solid ${hair}${sp.box ? `;border-bottom:1px solid ${hair}` : ''}`)}</td></tr>` : ''
  const quote = sp.quote ? `<tr><td align="center" style="padding:40px 56px 8px;font-family:${BODY};font-style:italic;font-size:21px;line-height:1.45;color:${bone[0]}">${esc(sp.quote)}</td></tr>` : ''
  const label = facts.ctaLabel ?? sp.cta
  const button = label ? `<tr><td align="center" style="padding:28px 32px 0">${T(`<tr><td bgcolor="${plate}" style="background:${plate};background-image:${plateGradient};border:1px solid ${ink};padding:3px;border-radius:3px"><a href="${href(facts.ctaUrl ?? brand.siteUrl)}" style="display:inline-block;padding:12px 28px;border:1px solid ${line};font-family:${DISPLAY};font-size:17px;letter-spacing:.05em;text-decoration:none;color:${on}">${esc(label)}</a></td></tr>`, '', '')}</td></tr>` : ''
  const rule = `<span style="color:${line}">&#8212;&#8212;&#8212;</span>`
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark only"><meta name="supported-color-schemes" content="dark only"><title>${esc(sp.label)}</title></head><body style="margin:0;padding:0;background:${page}">${T(`<tr><td align="center" style="padding:24px 12px">${T(
    `<tr><td align="center" bgcolor="${band}" style="padding:30px 32px 26px;background:${band};border-bottom:1px solid ${line};font-family:${TITLE};font-size:27px;line-height:1.2;color:${bright}">${esc(brand.name)}</td></tr>` +
    `<tr><td align="center" style="padding:34px 32px 0;font-family:${DISPLAY};font-size:13px;letter-spacing:.1em;color:${ink}">${esc(sp.kicker)}</td></tr>` +
    `<tr><td align="center" style="padding:10px 32px 8px"><h1 style="margin:0;font-family:${TITLE};font-size:36px;line-height:1.16;font-weight:400;font-kerning:none;letter-spacing:-.01em;color:${bone[0]}">${esc(sp.title)}</h1><div aria-hidden="true" style="margin:14px 0 2px;font-size:11px;line-height:1;color:${ink}">${rule}&nbsp;&nbsp;&#9670;&nbsp;&nbsp;${rule}</div><p style="margin:16px auto 0;max-width:440px;font-family:${BODY};font-size:18px;line-height:1.45;color:${bone[1]}">${esc(sp.lead)}</p></td></tr>` +
    factsHtml + quote + button +
    `<tr><td style="padding:36px 32px 28px">${T(`<tr><td align="center" style="padding-top:18px;font-family:${BODY};font-size:13px;line-height:1.5;color:${bone[3]}">${esc(brand.name)} · ${esc(brand.postalLine)}<br><a href="${href(brand.siteUrl)}" style="color:${ink}">Visit the site</a> &nbsp;·&nbsp; <a href="${href(brand.unsubscribeUrl)}" style="color:${ink}">Unsubscribe</a></td></tr>`, `border-top:1px solid ${hair}`)}</td></tr>`,
    `width:100%;max-width:600px;background:${card};border:1px solid ${hair};border-radius:3px`, ' width="600"')}</td></tr>`, `background:${page}`)}</body></html>`
  const text = [
    sp.title,
    sp.lead,
    ...sp.rows.map((r) => `${r.label}: ${r.value}`),
    sp.quote ? `"${sp.quote}"` : '',
    label ? `${label}: ${facts.ctaUrl ?? brand.siteUrl}` : '',
    `${brand.name} · ${brand.postalLine}`,
    `Unsubscribe: ${brand.unsubscribeUrl}`,
  ].filter(Boolean).join('\n\n')
  return { subject: sp.title.replace(/\.$/, ''), html, text }
}
