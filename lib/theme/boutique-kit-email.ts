// THE BOUTIQUE THEME'S ELEVEN EMAILS (theme id `boutique`): booking confirmation, reminder, welcome, review request, receipt, post,
// event, order, member, newsletter and inquiry. Shear's Email component made public (lib/theme/shear-kit-email.ts, line for line
// in layout): the sage-oat ground, a 600px paper card with a hairline, the studio's logo (or its name as a light wordmark) over a
// hairline with a clay fleuron, an optional arched photograph, sage caps kicker, the light Playfair heading whose last
// words fall into the sage italic, the lead, then (each only when the send has it) the ticket (a clay date tile beside the details
// on sand), labelled rows with a heavy-ruled total in clay numerals, item lines with thumbnails, a quote on a clay rule, the
// one-tap rating row; ONE sage pill with a quiet line under it, a sand note, the sign-off, and the forest footer with the studio's
// name, the address and the unsubscribe link.
// PURE: no React, no Supabase, no Next, so the catalog, a test and a render script read it the same way.
//
// EMAIL-SAFE BY CONSTRUCTION: nested tables, inline styles and bgcolor attributes; every colour is a literal from the design
// system's tokens.json (a mail client cannot resolve a CSS variable). No theme mark ships: a Space's own https logo is
// drawn when it has one, otherwise its name in the display face. Playfair and Mona Sans are named first and every stack ends in a system face.
//
// COPY RULES (the design system's Email README): the facts come from the real send. The defaults are the design's own words and
// what is true of any studio (move a visit by replying, what a first visit is); no sample person, date, price, card or
// order number ships as a default.
//
// PUBLIC: any Space that wears Boutique sends these; nothing here names a real studio.

export const BOUTIQUE_EMAIL_TYPES = ['booking-confirmation', 'reminder', 'welcome', 'review-request', 'receipt', 'post', 'event', 'order', 'member', 'newsletter', 'inquiry'] as const
type BoutiqueEmailType = (typeof BOUTIQUE_EMAIL_TYPES)[number]

/** The design system's tokens.json, Linen register. */
const E = {
  ground: '#ecede4', surface: '#fcfaf5', sand: '#f4efe5', ink: '#1f261c', muted: '#545e51', subtle: '#7a8374', line: '#dedfd4',
  primary: '#556650', primarySoft: '#e3e8dc', onPrimary: '#fbf8f2', accent: '#94573f', accentSoft: '#f3e5dc',
  deep: '#15211a', onDeep: '#f4efe5', onDeepMuted: '#b6c3ab', lineDeep: '#33402f',
} as const
const FD = "Playfair,'Playfair Display',Didot,Georgia,serif"
const FS = "'Mona Sans','Helvetica Neue',Arial,sans-serif"
const POLICY = 'Need to move it? Reply to this email. A day’s notice lets us offer your time to someone else.'

/** Who the email is from. */
export interface BoutiqueEmailBrand {
  name: string
  /** The Space's own logo (https only); without one the header draws the name as a wordmark. */
  logo?: string
  /** The footer: the postal line the law asks for, the Space's site, and the unsubscribe link. */
  postalLine: string
  siteUrl: string
  unsubscribeUrl: string
  /** The studio's own address and hours, for the footer's first lines. */
  address?: string
  hours?: string
}

interface Row { label: string; value: string; sub?: string }
interface Item { title: string; meta?: string; price?: string; image?: string; kicker?: string }

/** The Space's own facts for a send. Every field is optional. */
export interface BoutiqueEmailFacts {
  /** The heading (plain words; replaces the design's two-part heading). */
  title?: string
  lead?: string
  kicker?: string
  /** An https photograph for the arched hero. */
  image?: string
  /** The visit's start, stored wall clock as UTC parts: drawn as the clay date tile of the ticket. */
  date?: string
  rows?: Row[]
  total?: [label: string, value: string]
  items?: Item[]
  itemsTotal?: [label: string, value: string]
  quote?: string
  quoteBy?: string
  ctaUrl?: string
  ctaLabel?: string
  secondary?: string
  note?: string
  noteLabel?: string
  signer?: string
}

interface Spec { kicker: string; title: string; em?: string; lead: string; cta?: string; note?: string; noteLabel?: string; rating?: boolean }

function spec(type: BoutiqueEmailType): Spec {
  switch (type) {
    case 'booking-confirmation': return { kicker: 'You’re booked', title: 'See you', em: 'soon.', lead: 'Your time is held. Arrive ten minutes early to settle in with tea.', cta: 'Add to calendar', note: POLICY }
    case 'reminder': return { kicker: 'Tomorrow', title: 'A gentle', em: 'reminder.', lead: 'Your visit is tomorrow. We’re getting the room ready.', cta: 'Manage booking', note: 'Give yourself a few extra minutes to park and settle in.', noteLabel: 'Before you come' }
    case 'welcome': return { kicker: 'Welcome', title: 'You’re part of', em: 'the family.', lead: 'Here is how to book, what to expect on your first visit, and where to find us.', cta: 'Book your first visit', note: 'Every first visit begins with a short conversation about what you want, and ends with a few quiet minutes to rest.', noteLabel: 'Your first visit' }
    case 'review-request': return { kicker: 'How was it?', title: 'Tell us how', em: 'you feel.', lead: 'A few words help the next person find their way to rest. It takes a minute.', cta: 'Write a few words', rating: true }
    case 'receipt': return { kicker: 'Receipt', title: 'Thank', em: 'you.', lead: 'Your payment went through. Keep this for your records.', cta: 'View receipt' }
    case 'post': return { kicker: 'From the journal', title: 'A new', em: 'letter.', lead: 'Something we have been thinking about in the studio, written for you.', cta: 'Read the letter' }
    case 'event': return { kicker: 'Event', title: 'You’re', em: 'invited.', lead: 'A small evening at the studio. Places are limited, so reserve yours.', cta: 'Reserve a place' }
    case 'order': return { kicker: 'Order', title: 'On its', em: 'way.', lead: 'Your order is packed and ready. Here is what is in it.', cta: 'Track order' }
    case 'member': return { kicker: 'Membership', title: 'Your membership', em: 'is active.', lead: 'Your monthly session is ready to book whenever you are.', cta: 'Book this month’s session' }
    case 'newsletter': return { kicker: 'Letters', title: 'This month at', em: 'the studio.', lead: 'What is new, what is in season, and what is coming to the studio.', cta: 'Read the letter' }
    case 'inquiry': return { kicker: 'Message', title: 'We got', em: 'your note.', lead: 'Someone from the studio will write back within a day.', cta: '' }
  }
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const href = (u: string | undefined): string => (u && /^(https:\/\/|mailto:|tel:)/i.test(u) ? esc(u) : '#')
const img = (u: string | undefined): string | null => (u && /^https:\/\//i.test(u) ? esc(u) : null)
// Stored starts are the wall clock written as UTC parts (lib/time/zone.ts), so they are read back in UTC.
const MON = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' })
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', day: 'numeric' })
const WKD = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' })
const TIME = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' })

const CAP = `font-family:${FS};font-size:10px;line-height:14px;font-weight:700;letter-spacing:.24em;text-transform:uppercase;`
const T = (inner: string, style = '', width = ' width="100%"') => `<table role="presentation"${width} cellpadding="0" cellspacing="0" border="0"${style ? ` style="${style}"` : ''}>${inner}</table>`
const row = (inner: string, pad = '0 40px') => `<tr><td style="padding:${pad}">${inner}</td></tr>`

function rowsHtml(rows: Row[], ruledFirst: boolean): string {
  return rows.map((r, i) => {
    const top = i === 0 && !ruledFirst ? '' : `border-top:1px solid ${E.line};`
    return `<tr><td valign="top" style="padding:11px 0;${top}${CAP}color:${E.subtle}">${esc(r.label)}</td><td align="right" valign="top" style="padding:11px 0;${top}font-family:${FS};font-size:15px;line-height:22px;font-weight:500;color:${E.ink}">${esc(r.value)}${r.sub ? `<br><span style="font-size:13px;line-height:20px;font-weight:400;color:${E.muted}">${esc(r.sub)}</span>` : ''}</td></tr>`
  }).join('')
}
const totalHtml = (t: [string, string]) => `<tr><td style="padding:14px 0 0;border-top:2px solid ${E.ink};${CAP}color:${E.ink}">${esc(t[0])}</td><td align="right" style="padding:14px 0 0;border-top:2px solid ${E.ink};font-family:${FD};font-size:24px;line-height:28px;color:${E.accent}">${esc(t[1])}</td></tr>`

interface BoutiqueEmail { subject: string; html: string; text: string }

export function boutiqueKitEmail(type: BoutiqueEmailType, brand: BoutiqueEmailBrand, facts: BoutiqueEmailFacts = {}): BoutiqueEmail {
  const sp = spec(type)
  const title = facts.title ? esc(facts.title) : `${esc(sp.title)}${sp.em ? ` <em style="font-style:italic;color:${E.primary}">${esc(sp.em)}</em>` : ''}`
  const at = facts.date ? new Date(facts.date) : null
  const dated = at && !Number.isNaN(at.getTime()) ? at : null
  const rows = facts.rows ?? []
  const label = facts.ctaLabel ?? sp.cta
  const url = facts.ctaUrl ?? brand.siteUrl
  const note = facts.note ?? sp.note
  const out: string[] = []

  const logo = img(brand.logo)
  out.push(`<tr><td align="center" style="padding:36px 40px 0">${logo
    ? `<img src="${logo}" width="76" height="76" alt="${esc(brand.name)}" style="display:block;border:0;border-radius:50%">`
    : `<p style="margin:0;font-family:${FD};font-size:28px;line-height:34px;font-weight:300;letter-spacing:.16em;text-transform:uppercase;color:${E.ink}">${esc(brand.name)}</p>`}</td></tr>`)
  out.push(row(T(`<tr><td style="border-top:1px solid ${E.line};font-size:0;line-height:0">&nbsp;</td><td width="32" align="center" style="font-family:${FD};font-size:15px;line-height:1;color:${E.accent}">&#10086;</td><td style="border-top:1px solid ${E.line};font-size:0;line-height:0">&nbsp;</td></tr>`), '22px 40px 0'))
  const hero = img(facts.image)
  if (hero) out.push(row(`<img src="${hero}" width="520" alt="" style="display:block;width:100%;height:auto;border:0;border-radius:200px 200px 14px 14px">`, '28px 40px 0'))
  out.push(row(`<p style="margin:0;${CAP}color:${E.primary}">${esc(facts.kicker ?? sp.kicker)}</p><h1 style="margin:12px 0 0;font-family:${FD};font-size:38px;line-height:46px;font-weight:300;letter-spacing:-.01em;color:${E.ink}">${title}</h1><p style="margin:14px 0 0;font-family:${FS};font-size:16px;line-height:26px;color:${E.muted}">${esc(facts.lead ?? sp.lead)}</p>`, '26px 40px 0'))

  if (dated) {
    const tile = `<td width="112" align="center" valign="middle" bgcolor="${E.accentSoft}" style="padding:22px 0;background:${E.accentSoft};border-radius:14px 0 0 14px"><p style="margin:0;${CAP}color:${E.accent}">${esc(MON.format(dated))}</p><p style="margin:4px 0 2px;font-family:${FD};font-size:48px;line-height:50px;font-weight:300;color:${E.accent}">${esc(DAY.format(dated))}</p><p style="margin:0;font-family:${FS};font-size:13px;line-height:18px;font-weight:500;color:${E.ink}">${esc(WKD.format(dated))}<br>${esc(TIME.format(dated))}</p></td>`
    out.push(row(T(`<tr>${tile}<td valign="middle" bgcolor="${E.sand}" style="padding:8px 22px;background:${E.sand};border-radius:0 14px 14px 0">${T(rowsHtml(rows, false))}</td></tr>`), '26px 40px 0'))
  } else if (rows.length) {
    out.push(row(T(rowsHtml(rows, true) + (facts.total ? totalHtml(facts.total) : '')), '22px 40px 0'))
  }
  if (facts.items?.length) {
    out.push(row(T(facts.items.map((it, i) => {
      const top = i ? `border-top:1px solid ${E.line};` : ''
      const pic = img(it.image)
      return `<tr>${pic ? `<td width="76" valign="top" style="padding:14px 0;${top}"><img src="${pic}" width="64" height="64" alt="" style="display:block;border:0;border-radius:12px"></td>` : ''}<td valign="top" style="padding:14px 0 14px ${pic ? '12px' : '0'};${top}">${it.kicker ? `<p style="margin:0 0 4px;${CAP}color:${E.primary}">${esc(it.kicker)}</p>` : ''}<p style="margin:0;font-family:${FD};font-size:19px;line-height:26px;color:${E.ink}">${esc(it.title)}</p>${it.meta ? `<p style="margin:4px 0 0;font-family:${FS};font-size:14px;line-height:22px;color:${E.muted}">${esc(it.meta)}</p>` : ''}</td>${it.price ? `<td align="right" valign="top" style="padding:14px 0;${top}font-family:${FS};font-size:15px;line-height:26px;font-weight:500;color:${E.ink}">${esc(it.price)}</td>` : ''}</tr>`
    }).join('') + (facts.itemsTotal ? totalHtml(facts.itemsTotal) : '')), '18px 40px 0'))
  }
  if (facts.quote) {
    out.push(row(T(`<tr><td width="3" bgcolor="${E.accent}" style="background:${E.accent};border-radius:3px;font-size:0">&nbsp;</td><td style="padding:4px 0 4px 18px"><p style="margin:0;font-family:${FD};font-size:22px;line-height:32px;font-style:italic;font-weight:300;color:${E.ink}">“${esc(facts.quote)}”</p>${facts.quoteBy ? `<p style="margin:10px 0 0;${CAP}color:${E.subtle}">${esc(facts.quoteBy)}</p>` : ''}</td></tr>`), '26px 40px 0'))
  }
  if (sp.rating) {
    const cells = [1, 2, 3, 4, 5].map((n) => `<td width="20%" align="center" style="padding:0 ${n < 5 ? '6px' : '0'} 0 0"><a href="${href(`${url}${url.includes('?') ? '&' : '?'}rating=${n}`)}" style="display:block;padding:12px 0;border-radius:999px;background:${n === 5 ? E.primary : E.primarySoft};color:${n === 5 ? E.onPrimary : E.primary};font-family:${FS};font-size:15px;line-height:20px;font-weight:600;text-decoration:none">${n}</a></td>`).join('')
    out.push(row(`<p style="margin:0 0 12px;${CAP}color:${E.subtle}">One tap is enough</p>${T(`<tr>${cells}</tr><tr><td colspan="2" style="padding-top:8px;font-family:${FS};font-size:12px;line-height:16px;color:${E.subtle}">Not for me</td><td width="20%"></td><td colspan="2" align="right" style="padding-top:8px;font-family:${FS};font-size:12px;line-height:16px;color:${E.subtle}">Exactly what I needed</td></tr>`)}`, '26px 40px 0'))
  }
  if (label) {
    out.push(row(`${T(`<tr><td bgcolor="${E.primary}" style="background:${E.primary};border-radius:999px"><a href="${href(url)}" style="display:inline-block;padding:17px 34px;font-family:${FS};font-size:13px;line-height:16px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:${E.onPrimary};text-decoration:none">${esc(label)} &rarr;</a></td></tr>`, '', '')}${facts.secondary ? `<p style="margin:14px 0 0;font-family:${FS};font-size:14px;line-height:22px;color:${E.muted}">${esc(facts.secondary)}</p>` : ''}`, '30px 40px 0'))
  }
  if (note) {
    out.push(row(T(`<tr><td bgcolor="${E.sand}" style="padding:16px 20px;background:${E.sand};border-radius:12px;font-family:${FS};font-size:14px;line-height:22px;color:${E.muted}"><span style="${CAP}color:${E.accent}">${esc(facts.noteLabel ?? sp.noteLabel ?? 'Good to know')}</span><br>${esc(note)}</td></tr>`), '26px 40px 0'))
  }
  out.push(row(`<p style="margin:0;font-family:${FD};font-size:18px;line-height:26px;font-style:italic;font-weight:300;color:${E.ink}">With care,</p><p style="margin:2px 0 0;font-family:${FS};font-size:14px;line-height:22px;color:${E.muted}">${esc(facts.signer ?? `The ${brand.name} team`)}</p>`, '30px 40px 34px'))
  const foot = `<tr><td align="center" bgcolor="${E.deep}" style="padding:30px 32px 26px;background:${E.deep};border-radius:0 0 20px 20px">` +
    `<p style="margin:0 0 14px;font-family:${FD};font-size:22px;line-height:28px;font-weight:300;letter-spacing:.14em;text-transform:uppercase;color:${E.onDeep}">${esc(brand.name)}</p>` +
    `<p style="margin:0;font-family:${FS};font-size:13px;line-height:21px;color:${E.onDeep}">${esc(brand.name)}${brand.address ? ` · ${esc(brand.address)}` : ''}</p>` +
    (brand.hours ? `<p style="margin:2px 0 0;font-family:${FS};font-size:12px;line-height:20px;color:${E.onDeepMuted}">${esc(brand.hours)}</p>` : '') +
    `<p style="margin:16px 0 0;${CAP}color:${E.onDeep}"><a href="${href(brand.siteUrl)}" style="color:${E.onDeep};text-decoration:none">Book</a> &nbsp;·&nbsp; <a href="${href(brand.siteUrl)}" style="color:${E.onDeep};text-decoration:none">Visit the site</a></p>` +
    `<p style="margin:18px 0 0;padding-top:16px;border-top:1px solid ${E.lineDeep};font-family:${FS};font-size:11px;line-height:18px;color:${E.onDeepMuted}">You get this because you booked with or follow ${esc(brand.name)}. <a href="${href(brand.unsubscribeUrl)}" style="color:${E.onDeepMuted}">Unsubscribe</a><br>Sent on Frequency · ${esc(brand.postalLine)}</p></td></tr>`
  const pre = esc(facts.lead ?? sp.lead)
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(sp.kicker)}</title></head><body style="margin:0;padding:0;background:${E.ground}">` +
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${pre}</div>` +
    T(`<tr><td align="center" style="padding:32px 12px">${T(out.join('') + foot, `width:100%;max-width:600px;background:${E.surface};border:1px solid ${E.line};border-radius:20px`, ' width="600"')}</td></tr>`, `background:${E.ground}`) +
    `</body></html>`
  const headText = facts.title ?? (sp.em ? `${sp.title} ${sp.em}` : sp.title)
  const text = [
    facts.kicker ?? sp.kicker,
    headText,
    dated ? `${WKD.format(dated)}, ${MON.format(dated)} ${DAY.format(dated)}, ${TIME.format(dated)}.` : '',
    facts.lead ?? sp.lead,
    ...rows.map((r) => `${r.label}: ${r.value}${r.sub ? ` (${r.sub})` : ''}`),
    facts.total ? `${facts.total[0]}: ${facts.total[1]}` : '',
    ...(facts.items ?? []).map((it) => [it.title, it.meta, it.price].filter(Boolean).join(' · ')),
    facts.itemsTotal ? `${facts.itemsTotal[0]}: ${facts.itemsTotal[1]}` : '',
    facts.quote ? `"${facts.quote}"` : '',
    label ? `${label}: ${url}` : '',
    note ?? '',
    `With care, ${facts.signer ?? `the ${brand.name} team`}`,
    `${brand.name} · ${brand.postalLine}`,
    `Unsubscribe: ${brand.unsubscribeUrl}`,
  ].filter(Boolean).join('\n\n')
  return { subject: headText.replace(/\.$/, ''), html, text }
}
