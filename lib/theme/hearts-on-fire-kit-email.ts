// THE HEARTS ON FIRE THEME'S ELEVEN EMAILS (theme id `hearts-on-fire`): booking confirmation, reminder, welcome, review
// request, receipt, post, event, order, member, newsletter and inquiry. Built line for line from the export's own generator
// (kit/kit-surfaces.jsx `emailHTML`, which also wrote design_handoff_frequency_theme/kit/email/*.html): a charcoal page, a
// 600px surface card, the wordmark with a small descriptor, the teal and fall rule, a mono kicker, the two-tone condensed
// heading, a lead, an optional card, labelled rows or quote, ONE teal button with charcoal text, and the charcoal footer.
// PURE: no React, no Supabase, no Next, so the catalog, a test and a render script read it the same way.
//
// EMAIL-SAFE BY CONSTRUCTION: tables and inline styles; every colour is the export's literal hex (kit HEX, the same values as
// tokens/colors.css), since a mail client cannot resolve a CSS variable. The stacks are the export's: Sofia Sans Extra
// Condensed then Arial Narrow and Impact for display, Barlow then Helvetica Neue and Arial for body, IBM Plex Mono for labels.
//
// COPY RULES (owner 2026-12-10): the export's sample facts are cut, not shipped as defaults: no sample member (Marco), date,
// time, address, price, receipt or order number, cadence, or quote. Those come in as facts from a real send; with none, the
// email says only what is always true. The footer is the Space's own postal line, site and unsubscribe link.
//
// THEME FENCE: a private theme. Its letters belong to the `heart-on-fire` Space and reach it through the catalog and senders.

export const HOF_EMAIL_TYPES = ['booking-confirmation', 'reminder', 'welcome', 'review-request', 'receipt', 'post', 'event', 'order', 'member', 'newsletter', 'inquiry'] as const
export type HofEmailType = (typeof HOF_EMAIL_TYPES)[number]

/** The export's kit HEX (kit/kit-surfaces.jsx), the same values as tokens/colors.css. */
const E = {
  charcoal: '#111418', surface: '#181C22', raised: '#222831', hairline: '#2E3642', muted: '#7C8798', secondary: '#A9B2C0',
  primary: '#E9ECF1', teal: '#00A6C8', tealText: '#2CC4E0', fall: '#D4703E',
} as const
const FD = "'Sofia Sans Extra Condensed','Arial Narrow',Impact,Arial,sans-serif"
const FB = "Barlow,'Helvetica Neue',Arial,sans-serif"
const FM = "'IBM Plex Mono',Menlo,Consolas,monospace"

/** Who the email is from. */
export interface HofEmailBrand {
  name: string
  /** The footer: the postal line the law asks for, the Space's site, and the unsubscribe link. */
  postalLine: string
  siteUrl: string
  unsubscribeUrl: string
}

/** A labelled row: label, value, and an optional second line. */
export type HofRow = [label: string, value: string, sub?: string]

/** The Space's own facts for a send. Every field is optional. */
export interface HofEmailFacts {
  subject?: string
  /** The two-tone heading: the first part in primary, the second in teal. */
  heading?: [string, string?]
  kicker?: string
  lead?: string
  /** The card of labelled facts (booking confirmation, member). */
  card?: [string, string][]
  rows?: HofRow[]
  quote?: string
  ctaUrl?: string
  ctaLabel?: string
}

interface Spec { subject: string; descriptor: string; kicker: string; heading: [string, string?]; lead: string; card?: [string, string][]; rows?: HofRow[]; quote?: string; button: string }

/** The export's eleven K.EMAILS, with its sample facts taken out. */
function spec(type: HofEmailType, name: string): Spec {
  switch (type) {
    case 'booking-confirmation': return { subject: 'You’re in', descriptor: 'Booking', kicker: 'Booking confirmed', heading: ['You’re in. ', 'See you there.'], lead: 'Your seat is held. The host will send the address before the night.', card: [['Night', 'Visit a Circle Night'], ['Price', 'Free']], button: 'Change or cancel' }
    case 'reminder': return { subject: 'Coming up', descriptor: 'Reminder', kicker: 'Coming up', heading: ['Coming up. ', 'Come as you are.'], lead: 'Here is everything for the night.', button: 'Manage booking' }
    case 'welcome': return { subject: `Welcome to ${name}`, descriptor: 'Welcome', kicker: 'Welcome', heading: ['Glad you’re ', 'here.'], lead: 'Three ways to start, in the order most men take them.', rows: [['01', 'Visit a Circle Night', 'Sit in once, no commitment'], ['02', 'Meet your host', 'He writes before your first night'], ['03', 'Read the PULSE guide', 'Five beats, ten minutes']], button: 'Book your first night' }
    case 'review-request': return { subject: 'How was your night?', descriptor: 'Reviews', kicker: 'One question', heading: ['How was ', 'your night?'], lead: 'A line from you helps the next man walk in.', button: 'Leave a review' }
    case 'receipt': return { subject: 'Your receipt', descriptor: 'Receipt', kicker: 'Receipt', heading: ['Thank you. ', 'Paid in full.'], lead: 'Keep this for your records.', button: 'View receipt' }
    case 'post': return { subject: 'New in the library', descriptor: 'Library', kicker: 'New in the library', heading: ['Something to ', 'sit with.'], lead: 'New from the hosts.', button: 'Read' }
    case 'event': return { subject: 'Nights coming up', descriptor: 'What’s happening', kicker: 'What’s happening', heading: ['Nights ', 'coming up.'], lead: 'Save a spot before they fill.', button: 'Save a spot' }
    case 'order': return { subject: 'Your order', descriptor: 'Order', kicker: 'Order', heading: ['Your order ', 'is on its way.'], lead: 'Here is what you bought and how it reaches you.', button: 'Track order' }
    case 'member': return { subject: 'You’re a Circle member', descriptor: 'Membership', kicker: 'Membership', heading: ['You’re a ', 'Circle member.'], lead: 'Your membership starts today.', button: 'Manage membership' }
    case 'newsletter': return { subject: 'The letter', descriptor: 'The letter', kicker: 'The letter', heading: ['The year turns. ', 'So do we.'], lead: 'Each season the circles take up a new theme. Here is what comes next.', button: 'Book a night' }
    case 'inquiry': return { subject: 'We got your message', descriptor: 'Inquiry', kicker: 'Message received', heading: ['Got it. ', 'A host will reply.'], lead: 'Here is what you sent. A host answers by email.', button: 'Visit the site' }
  }
}

const esc = (s: string): string => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const href = (u: string | undefined): string => (u && /^(https:\/\/|mailto:)/i.test(u) ? esc(u) : '#')
const hostOf = (u: string): string => { try { return new URL(u).host.replace(/^www\./, '') } catch { return u } }

export interface HofEmail { subject: string; html: string; text: string }

export function hofKitEmail(type: HofEmailType, brand: HofEmailBrand, facts: HofEmailFacts = {}): HofEmail {
  const s = spec(type, brand.name)
  const t: Spec = {
    ...s,
    subject: facts.subject ?? s.subject, kicker: facts.kicker ?? s.kicker, heading: facts.heading ?? s.heading, lead: facts.lead ?? s.lead,
    card: facts.card ?? s.card, rows: facts.rows ?? s.rows, quote: facts.quote ?? s.quote, button: facts.ctaLabel ?? s.button,
  }
  const lb = (x: string, c: string = E.muted) => `<span style="font:500 11px/1.3 ${FM};letter-spacing:.12em;text-transform:uppercase;color:${c}">${esc(x)}</span>`
  const rows = (t.rows ?? []).map(([a, b, c]) => `<tr><td style="padding:14px 0;border-bottom:1px solid ${E.hairline};vertical-align:top;width:110px">${lb(a, E.tealText)}</td><td style="padding:14px 0;border-bottom:1px solid ${E.hairline};font:600 16px/1.4 ${FB};color:${E.primary}">${esc(b)}${c ? `<br><span style="font:400 14px/1.5 ${FB};color:${E.secondary}">${esc(c)}</span>` : ''}</td></tr>`).join('')
  const card = t.card?.length ? `<tr><td style="padding:0 40px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${E.raised};border:1px solid ${E.hairline}"><tr><td style="padding:20px 24px">${t.card.map(([k, v]) => `<p style="margin:0 0 10px">${lb(k)}<br><span style="font:600 16px/1.4 ${FB};color:${E.primary}">${esc(v)}</span></p>`).join('')}</td></tr></table></td></tr>` : ''
  const quote = t.quote ? `<tr><td style="padding:0 40px 24px"><p style="margin:0;padding-left:16px;border-left:2px solid ${E.teal};font:400 18px/1.5 ${FB};color:${E.primary}">${esc(t.quote)}</p></td></tr>` : ''
  const cta = facts.ctaUrl ?? brand.siteUrl
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="dark"><title>${esc(t.subject)}</title></head>
<body style="margin:0;padding:0;background:${E.charcoal}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${E.charcoal}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background:${E.surface};border:1px solid ${E.hairline}">
<tr><td style="padding:20px 40px;border-bottom:1px solid ${E.hairline}"><table role="presentation" width="100%"><tr><td style="font:800 22px/1 ${FD};text-transform:uppercase;color:${E.primary};letter-spacing:.02em">${esc(brand.name)}</td><td align="right">${lb(t.descriptor)}</td></tr></table></td></tr>
<tr><td style="padding:0"><table role="presentation" width="100%"><tr><td style="height:6px;background:${E.teal};font-size:0;line-height:0">&nbsp;</td><td width="90" style="height:6px;background:${E.fall};font-size:0;line-height:0">&nbsp;</td></tr></table></td></tr>
<tr><td style="padding:36px 40px 8px">${lb(t.kicker, E.tealText)}</td></tr>
<tr><td style="padding:0 40px 16px;font:800 44px/0.95 ${FD};text-transform:uppercase;color:${E.primary}">${esc(t.heading[0])}<span style="color:${E.tealText}">${esc(t.heading[1] || '')}</span></td></tr>
<tr><td style="padding:0 40px 24px;font:400 16px/1.55 ${FB};color:${E.secondary}">${esc(t.lead)}</td></tr>
${card}${rows ? `<tr><td style="padding:0 40px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${E.hairline}">${rows}</table></td></tr>` : ''}${quote}
<tr><td style="padding:8px 40px 40px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:${E.teal}"><a href="${href(cta)}" style="display:inline-block;padding:16px 28px;font:600 13px/1 ${FM};letter-spacing:.12em;text-transform:uppercase;color:${E.charcoal};text-decoration:none">${esc(t.button)} &rarr;</a></td></tr></table></td></tr>
<tr><td style="padding:24px 40px;border-top:1px solid ${E.hairline};background:${E.charcoal}"><p style="margin:0 0 8px;font:400 13px/1.5 ${FB};color:${E.muted}">${esc(brand.name)} · ${esc(brand.postalLine)}</p><p style="margin:0;font:400 13px/1.5 ${FB};color:${E.muted}"><a href="${href(brand.siteUrl)}" style="color:${E.tealText}">${esc(hostOf(brand.siteUrl))}</a> · <a href="${href(brand.unsubscribeUrl)}" style="color:${E.tealText}">Unsubscribe</a> · A Space on Frequency</p></td></tr>
</table></td></tr></table></body></html>`
  const text = [
    t.kicker,
    `${t.heading[0]}${t.heading[1] ?? ''}`.trim(),
    t.lead,
    ...(t.card ?? []).map(([k, v]) => `${k}: ${v}`),
    ...(t.rows ?? []).map(([a, b, c]) => `${a}: ${b}${c ? ` (${c})` : ''}`),
    t.quote ? `"${t.quote}"` : '',
    `${t.button}: ${cta}`,
    `${brand.name} · ${brand.postalLine}`,
    `Unsubscribe: ${brand.unsubscribeUrl}`,
  ].filter(Boolean).join('\n\n')
  return { subject: t.subject, html, text }
}
