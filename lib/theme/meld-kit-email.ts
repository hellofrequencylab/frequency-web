// THE MELD THEME'S ELEVEN EMAILS (code id `meld`, LIVE-3385): confirm, reminder, welcome, review, receipt, post, event, order,
// member, letter and inquiry. Built line for line from the Claude Design export's KitEmails template: a sand page, the
// lockup with a small kind label beside it, ONE tinted panel (sea, sun, clay or white) holding the eyebrow, the heading, a
// soft line, an optional date chip or labelled rows, and one clay pill button; then the footer line. PURE: no React, no
// Supabase, no Next, so the catalog, a test and a render script read it the same way.
//
// EMAIL-SAFE BY CONSTRUCTION: nested tables, inline styles and bgcolor attributes; every colour is a literal from the
// export's tokens.css (a mail client cannot resolve a CSS variable). The lockup is the export's own SVG rendered to PNG
// (public/programs/meld/lockup.png), since mail clients drop SVG. Bricolage Grotesque and Hanken Grotesk are named first and
// every stack ends in Arial.
//
// MELD RULES: no set day, time or length (owner 2026-12-09: "Meld time should not be set"), so a gathering shows its date
// and "Your host shares the time"; receipts and orders say Free (Meld never charges at the table). The defaults below are
// the design's own words with its sample people taken out; a send hands in the real facts.
//
// THEME FENCE: a private theme. Its letters belong to the `meld` Space and reach it through the catalog and the senders only.

export const MELD_EMAIL_TYPES = ['booking-confirmation', 'reminder', 'welcome', 'review-request', 'receipt', 'post', 'event', 'order', 'member', 'newsletter', 'inquiry'] as const
type MeldEmailType = (typeof MELD_EMAIL_TYPES)[number]

/** Day palette, from the export's tokens.css (the emails are Day only, as the export draws them). */
const C = {
  page: '#F1E6D4', raised: '#FFFFFF', ink: '#2A1F1A', soft: '#5A4A40', muted: '#6E5E52', line: '#E3D5C2',
  clay: '#B4471F', onClay: '#FFFFFF', sea: '#1F6F6B', sun: '#F2B33D', onSun: '#2A1F1A',
  seaSoft: '#DCEDE9', sunSoft: '#FCEBC4', claySoft: '#F6DDD0',
} as const
type Tint = 'sea' | 'sun' | 'clay' | 'plain'
const PANEL: Record<Tint, string> = { sea: C.seaSoft, sun: C.sunSoft, clay: C.claySoft, plain: C.raised }

const DISPLAY = "'Bricolage Grotesque','Hanken Grotesk',Arial,sans-serif"
const BODY = "'Hanken Grotesk',Arial,sans-serif"
const LOCKUP = 'https://frequencylocal.com/programs/meld/lockup.png'

/** Who the email is from. */
export interface MeldEmailBrand {
  name: string
  /** The footer: the postal line the law asks for, the Space's site, and the unsubscribe (or "change how often") link. */
  postalLine: string
  siteUrl: string
  unsubscribeUrl: string
}

interface Row { label: string; value: string }

/** The Space's own facts for a send. Every field is optional. */
export interface MeldEmailFacts {
  /** The heading (the design's sample names are not defaults). */
  title?: string
  lead?: string
  /** Labelled rows (receipt, order, inquiry). */
  rows?: Row[]
  /** A quoted line (the post's excerpt, the inquiry's message, a new member's first ask). */
  quote?: string
  /** A gathering's date (stored wall clock as UTC parts): drawn as the date chip, never with a time. */
  date?: string
  ctaUrl?: string
  ctaLabel?: string
}

interface Spec { kind: string; label: string; tint: Tint; eyebrow?: string; title: string; lead: string; rows: Row[]; quote?: string; cta?: string; note?: string }

function spec(type: MeldEmailType, f: MeldEmailFacts): Spec {
  const rows = (d: Row[]) => (f.rows?.length ? f.rows : d)
  switch (type) {
    case 'booking-confirmation': return { kind: 'Your spot', label: 'Confirm', tint: 'sea', title: f.title ?? 'You’re in.', lead: f.lead ?? 'Your spot is saved. Your host shares the address and the time before you go.', rows: [], cta: 'Add to calendar' }
    case 'reminder': return { kind: 'Reminder', label: 'Reminder', tint: 'sun', eyebrow: 'Coming up', title: f.title ?? 'Your Circle meets soon.', lead: f.lead ?? 'Bring what you’re working on, and your ask.', rows: [], cta: 'I’m coming' }
    case 'welcome': return { kind: 'Welcome', label: 'Welcome', tint: 'clay', eyebrow: 'Welcome to Meld', title: f.title ?? 'Don’t build it alone.', lead: f.lead ?? 'You just joined a free, local movement of business owners who meet on purpose. Here’s the one thing to do first: find your Circle.', rows: [], cta: 'Find a Circle' }
    case 'review-request': return { kind: 'Quick question', label: 'Review', tint: 'plain', title: f.title ?? 'How was your Circle?', lead: f.lead ?? 'One tap. It helps your host make the next one better.', rows: [], cta: 'Tell us' }
    case 'receipt': return { kind: 'Record', label: 'Receipt', tint: 'plain', title: f.title ?? 'Your spot, on record', lead: f.lead ?? '', rows: rows([{ label: 'Gathering', value: 'Gathering name' }, { label: 'Place', value: 'Town, address from your host' }, { label: 'Cost', value: 'Free' }]), note: 'Meld never charges at the table.' }
    case 'post': return { kind: 'Meld Channel', label: 'Post', tint: 'plain', eyebrow: 'New in the Meld Channel', title: f.title ?? 'New notes in the Meld Channel', lead: f.lead ?? '', rows: [], quote: f.quote, cta: 'Read it' }
    case 'event': return { kind: 'New near you', label: 'Event', tint: 'sun', eyebrow: 'New near you', title: f.title ?? 'A gathering is coming to your town.', lead: f.lead ?? 'New faces from every Circle in town. Your host shares the time.', rows: [], cta: 'Save a spot' }
    case 'order': return { kind: 'Host kit', label: 'Order', tint: 'plain', title: f.title ?? 'Your host kit is on its way', lead: f.lead ?? '', rows: rows([{ label: 'Kit', value: 'Meld host kit' }, { label: 'Inside', value: 'Table tents, stickers, the ask cards' }, { label: 'Cost', value: 'Free for new hosts' }]), note: 'Everything you need to run your first Circle.' }
    case 'member': return { kind: 'Your Circle', label: 'Member', tint: 'sea', title: f.title ?? 'Someone joined your Circle', lead: f.lead ?? 'Say hi before you meet.', rows: [], quote: f.quote, cta: 'Say hi' }
    case 'newsletter': return { kind: 'Season note', label: 'Letter', tint: 'clay', eyebrow: 'Season note', title: f.title ?? 'Nobody’s coming to save small business.', lead: f.lead ?? 'Good. Here’s what’s next this season, and how to start a Circle in your town.', rows: [], quote: f.quote, cta: 'Read the note' }
    case 'inquiry': return { kind: 'Inquiry', label: 'Inquiry', tint: 'plain', title: f.title ?? 'We got your message.', lead: f.lead ?? 'A person reads every note and writes back by email.', rows: rows([]), quote: f.quote }
  }
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const href = (u: string | undefined): string => (u && /^(https:\/\/|mailto:)/i.test(u) ? esc(u) : '#')
// Stored starts are the wall clock written as UTC parts (lib/time/zone.ts), so they are read back in UTC.
const MON = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' })
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', day: 'numeric' })
const WKD = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' })

interface MeldEmail { subject: string; html: string; text: string }

export function meldKitEmail(type: MeldEmailType, brand: MeldEmailBrand, facts: MeldEmailFacts = {}): MeldEmail {
  const sp = spec(type, facts)
  const T = (inner: string, style = '', width = ' width="100%"') => `<table role="presentation"${width} cellpadding="0" cellspacing="0"${style ? ` style="${style}"` : ''}>${inner}</table>`
  const at = facts.date ? new Date(facts.date) : null
  const dateChip = at && !Number.isNaN(at.getTime())
    ? `<tr><td style="padding:0 0 16px">${T(`<tr><td align="center" bgcolor="${C.sun}" style="background:${C.sun};border-radius:14px;padding:8px 14px;font-family:${BODY};color:${C.onSun}"><div style="font-size:13px;line-height:16px;font-weight:bold;text-transform:uppercase;letter-spacing:.04em">${MON.format(at)}</div><div style="font-family:${DISPLAY};font-size:30px;line-height:32px;font-weight:800">${DAY.format(at)}</div><div style="font-size:13px;line-height:16px">${WKD.format(at)}</div></td></tr>`, '', '')}</td></tr>`
    : ''
  const eyebrow = sp.eyebrow ? `<tr><td style="padding:0 0 10px;font-family:${BODY};font-size:14px;line-height:18px;font-weight:bold;letter-spacing:.04em;color:${C.muted}">${esc(sp.eyebrow)}</td></tr>` : ''
  const lead = sp.lead ? `<tr><td style="padding:12px 0 0;font-family:${BODY};font-size:18px;line-height:28px;color:${C.soft}">${esc(sp.lead)}</td></tr>` : ''
  const rowsHtml = sp.rows.length
    ? `<tr><td style="padding:18px 0 0">${T(sp.rows.map((r, i) => `<tr><td style="padding:12px 0;${i ? `border-top:1px solid ${C.line};` : ''}font-family:${BODY};font-size:15px;font-weight:bold;color:${C.muted};width:110px;vertical-align:top">${esc(r.label)}</td><td style="padding:12px 0;${i ? `border-top:1px solid ${C.line};` : ''}font-family:${BODY};font-size:17px;line-height:24px;color:${C.ink}">${esc(r.value)}</td></tr>`).join(''))}</td></tr>`
    : ''
  const quote = sp.quote ? `<tr><td style="padding:18px 0 0">${T(`<tr><td style="padding:4px 0 4px 16px;border-left:3px solid ${C.clay};font-family:${BODY};font-size:18px;line-height:28px;font-style:italic;color:${C.ink}">“${esc(sp.quote)}”</td></tr>`)}</td></tr>` : ''
  const note = sp.note ? `<tr><td style="padding:14px 0 0;font-family:${BODY};font-size:15px;line-height:22px;color:${C.muted}">${esc(sp.note)}</td></tr>` : ''
  const label = facts.ctaLabel ?? sp.cta
  const button = label ? `<tr><td style="padding:24px 0 0">${T(`<tr><td bgcolor="${C.clay}" style="background:${C.clay};border-radius:999px"><a href="${href(facts.ctaUrl ?? brand.siteUrl)}" style="display:inline-block;padding:14px 28px;font-family:${BODY};font-size:18px;line-height:22px;font-weight:bold;text-decoration:none;color:${C.onClay}">${esc(label)} &rarr;</a></td></tr>`, '', '')}</td></tr>` : ''
  const panel = T(
    `<tr><td style="padding:32px">${T(dateChip + eyebrow + `<tr><td><h1 style="margin:0;font-family:${DISPLAY};font-size:34px;line-height:38px;font-weight:800;letter-spacing:-.01em;color:${C.ink}">${esc(sp.title)}</h1></td></tr>` + lead + rowsHtml + quote + note + button)}</td></tr>`,
    `background:${PANEL[sp.tint]};border-radius:24px`,
  )
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(sp.label)}</title></head><body style="margin:0;padding:0;background:${C.page}">${T(`<tr><td align="center" style="padding:24px 12px">${T(
    `<tr><td style="padding:4px 6px 14px">${T(`<tr><td><img src="${LOCKUP}" width="130" height="32" alt="${esc(brand.name)}" style="display:block;border:0"></td><td align="right" style="font-family:${BODY};font-size:15px;color:${C.muted}">${esc(sp.kind)}</td></tr>`)}</td></tr>` +
    `<tr><td>${panel}</td></tr>` +
    `<tr><td style="padding:16px 6px 0;font-family:${BODY};font-size:15px;line-height:22px;color:${C.muted}">You get this because you joined ${esc(brand.name)}. <a href="${href(brand.unsubscribeUrl)}" style="color:${C.sea}">Change how often</a><br>${esc(brand.name)} is Frequency’s business branch. ${esc(brand.postalLine)}<br><a href="${href(brand.siteUrl)}" style="color:${C.sea}">Visit the site</a></td></tr>`,
    'width:100%;max-width:600px', ' width="600"')}</td></tr>`, `background:${C.page}`)}</body></html>`
  const text = [
    sp.eyebrow ?? '',
    sp.title,
    at && !Number.isNaN(at.getTime()) ? `${WKD.format(at)}, ${MON.format(at)} ${DAY.format(at)}. Your host shares the time.` : '',
    sp.lead,
    ...sp.rows.map((r) => `${r.label}: ${r.value}`),
    sp.quote ? `"${sp.quote}"` : '',
    sp.note ?? '',
    label ? `${label}: ${facts.ctaUrl ?? brand.siteUrl}` : '',
    `${brand.name} · ${brand.postalLine}`,
    `Change how often: ${brand.unsubscribeUrl}`,
  ].filter(Boolean).join('\n\n')
  return { subject: sp.title.replace(/\.$/, ''), html, text }
}
