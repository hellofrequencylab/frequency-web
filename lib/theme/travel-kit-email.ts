// THE TRAVEL THEME'S ELEVEN EMAILS (code id `travel`, LIVE-3232): confirm, reminder, welcome, review, receipt, post, event,
// order, member, letter and inquiry, each in Day and Night. Built line for line from the Claude Design export "Travel Design
// System", ui_kits/email/email.js: the sender name in the display face over a dotted route rule, the lagoon label, the
// Funnel Display heading, the rounded facts card, the round date stamp, the hairline list, the coral pill button (one per
// email), the paper postcard, the gift card with its dotted tear line and the postal footer. PURE: no React, no Supabase, no
// Next, so the catalog, a test and a render script read it the same way.
//
// EMAIL-SAFE BY CONSTRUCTION: tables, 600px, inline styles. Every colour is a literal: the two palettes below are the export's
// own (email.js `T.day` and `T.night`, keyed by token name), because a mail client cannot resolve a CSS variable. Funnel
// Display and Funnel Sans are named first and every stack ends in the export's fallbacks, so the letter reads without them.
//
// REAL DATA ONLY: the export's sample record (a traveler, a trip, prices, a QR drawing) is never typed here. Names, dates,
// amounts, codes and links come from the send's arguments, and a part whose facts are missing is not drawn: no row without a
// value, no welcome card without a real QR, no price unless an amount was passed in. Traveler form answers have no
// field here and never reach an email. VOICE: the fixed words are the export's own.

import { travelOwnerAccentVars } from '@/lib/theme/travel-accent'

export const TRAVEL_EMAIL_TYPES = ['confirm', 'reminder', 'welcome', 'review', 'receipt', 'post', 'event', 'order', 'member', 'letter', 'inquiry'] as const
type TravelEmailType = (typeof TRAVEL_EMAIL_TYPES)[number]
type TravelEmailMode = 'day' | 'night'

/** The two registers, from email.js `T`: Day "Paper and sea" and Night "Dusk at the water". */
const PALETTE = {
  day: { sunken: '#F1E7D9', canvas: '#FAF4EC', card: '#FFFCF7', strong: '#221A16', body: '#43372F', muted: '#6B5D53', hair: '#E3DCCD', rule: '#B9B6AC', accent: '#0B5A62', action: '#C8402A', onAction: '#FFFFFF', stamp: '#A93320' },
  night: { sunken: '#081C1B', canvas: '#0C2624', card: '#12322F', strong: '#F4EEDF', body: '#D5D9CF', muted: '#9FB3AC', hair: '#28433F', rule: '#5B726C', accent: '#5FD0CC', action: '#FF8A6E', onAction: '#1A1410', stamp: '#FF8A6E' },
} as const
/** The postcard stays paper white in both registers (guidelines/email.md). */
const POSTCARD = { paper: '#FFFFFF', ink: '#221A16', hair: '#E3DCCD', muted: '#6B5D53' }

const FD = "'Funnel Display','Helvetica Neue',Helvetica,Arial,sans-serif"
const FS = "'Funnel Sans','Helvetica Neue',Helvetica,Arial,sans-serif"
const FONT_SHEET = 'https://fonts.googleapis.com/css2?family=Funnel+Display:wght@500;600&family=Funnel+Sans:wght@400;500;600;700&display=swap'

/** Who the email is from. */
export interface TravelEmailBrand {
  name: string
  /** The footer: the postal line the law asks for, the Space's site and the unsubscribe link. */
  postalLine: string
  siteUrl: string
  unsubscribeUrl: string
  /** The owner's brand accent: Lagoon or none keeps the export's ink; Coral, Gold or a hex re-inks it (LIVE-3570). */
  accent?: string | null
}

interface Row { label: string; value: string }
interface Item { title: string; line: string; meta?: string }
/** A trip on the "new trips" letter. `left` and `group` are counts from the trip's own tiers. */
interface Trip { title: string; dates: string; place?: string; left?: number; group?: number; waitlist?: boolean }

/** The send's own facts. Every field is optional, and a part with no facts is left out. */
interface TravelEmailFacts {
  /** The reader's first name. */
  firstName?: string
  /** The host who signs or replies. */
  host?: string
  /** The postcard's sign-off line (all the hosts' names). Absent: the sender's name. */
  hosts?: string
  /** The round date stamp: a short top line (a month) over the large one (a day). */
  stamp?: { top: string; main: string }
  /** confirm: the booking. */
  trip?: { title?: string; dates?: string; room?: string; meet?: string }
  /** reminder: how many days are left, the arrival facts and the welcome card's QR. */
  daysToGo?: number
  arrival?: { meetingPoint?: string; arrivalTime?: string; whoMeets?: string; pack?: string }
  /** The welcome card's QR as its square grid of modules (true is a dark cell). */
  qr?: boolean[][]
  /** welcome: the trip group's name and how many people have said hello. */
  groupName?: string
  groupCount?: number
  /** welcome and post: the hairline list. */
  items?: Item[]
  /** receipt: what was paid. Every amount comes from the order. */
  receipt?: { kind?: 'deposit' | 'balance' | 'gift'; item?: string; tier?: string; paid?: string; balanceLeft?: string; balanceDue?: string; nudgeDays?: number; date?: string; ctaLabel?: string }
  /** event: the trips that opened. */
  trips?: Trip[]
  /** order: the gift card's code and value. */
  gift?: { code?: string; value?: string }
  /** member: the plan's rows, and a closing line in the owner's words. */
  rows?: Row[]
  note?: string
  /** letter: the owner's own words. */
  letter?: { issue?: string; title?: string; paragraphs?: string[]; signoff?: string; ctaLabel?: string }
  /** inquiry: the message they sent, the stated reply time and the length of the call on offer. */
  message?: string
  replyTime?: string
  callMinutes?: number
  /** A photo (reminder, event, letter). */
  photo?: { url: string; alt: string }
  calendarUrl?: string
  /** Where the one button goes. Absent: the site. */
  ctaUrl?: string
}

interface Part { h: string; t: string }
interface TravelEmail { subject: string; html: string; text: string }
const none: Part = { h: '', t: '' }

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** A link target: https or mailto only, so a stray value can never put a script URL in a button. */
const href = (u: string | undefined): string => (u && /^(https:\/\/|mailto:)/i.test(u) ? esc(u) : '#')
const https = (u: string | undefined): string | null => (u && /^https:\/\//i.test(u) ? esc(u) : null)
const WORDS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve']
const count = (n: number): string => WORDS[n - 1] ?? String(n)
const kept = (rows: Array<[string, string | undefined]>): Row[] => rows.filter((r): r is [string, string] => Boolean(r[1]?.trim())).map(([label, value]) => ({ label, value }))

/** Build one of the eleven Travel emails. Pure: same input, same bytes. */
export function travelKitEmail(type: TravelEmailType, mode: TravelEmailMode, brand: TravelEmailBrand, facts: TravelEmailFacts = {}): TravelEmail {
  const own = travelOwnerAccentVars(brand.accent)
  const c = own ? { ...PALETTE[mode], accent: own[mode === 'night' ? '--tv-owner-accent-night' : '--tv-owner-accent']! } : PALETTE[mode]
  const f = facts
  const name = f.firstName?.trim()
  const host = f.host?.trim()

  // The export's helpers, one for one (email.js p, h1, h2, label, btn, kv, stamp, dots, photo, row).
  const p = (x: string, muted = false, html = esc(x)): Part => ({ h: `<p style="margin:0 0 16px;font:400 16px/1.6 ${FS};color:${muted ? c.muted : c.body}">${html}</p>`, t: x })
  const h1 = (x: string): Part => ({ h: `<h1 style="margin:0 0 16px;font:600 34px/1.1 ${FD};color:${c.strong};letter-spacing:-.01em">${esc(x)}</h1>`, t: x })
  const h2 = (x: string): string => `<h2 style="margin:0 0 6px;font:600 20px/1.25 ${FD};color:${c.strong}">${esc(x)}</h2>`
  const label = (x: string): Part => ({ h: `<p style="margin:0 0 10px;font:600 13px/1.3 ${FS};color:${c.accent}">${esc(x)}</p>`, t: x })
  const btn = (x: string, url = f.ctaUrl ?? brand.siteUrl): Part => ({ h: `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 8px"><tr><td style="background:${c.action};border-radius:999px"><a href="${href(url)}" style="display:inline-block;padding:15px 28px;font:600 16px/1 ${FS};color:${c.onAction};text-decoration:none">${esc(x)}</a></td></tr></table>`, t: `${x}: ${url}` })
  const kv = (rows: Row[]): Part => (rows.length
    ? { h: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;background:${c.card};border-radius:24px">${rows.map((r, i) => `<tr><td style="padding:13px 18px;font:600 13px/1.3 ${FS};color:${c.muted};${i ? `border-top:1px solid ${c.hair}` : ''}" width="38%">${esc(r.label)}</td><td style="padding:13px 18px;font:600 16px/1.3 ${FS};color:${c.strong};${i ? `border-top:1px solid ${c.hair}` : ''}">${esc(r.value)}</td></tr>`).join('')}</table>`, t: rows.map((r) => `${r.label}: ${r.value}`).join('\n') }
    : none)
  const stamp = (top: string, main: string): string => `<table role="presentation" cellpadding="0" cellspacing="0" align="right" style="margin:0 0 8px 16px"><tr><td width="76" height="76" align="center" valign="middle" style="border:2px solid ${c.stamp};border-radius:50%;font:700 13px/1.1 ${FS};color:${c.stamp}">${esc(top)}<br><span style="font:600 24px/1 ${FD}">${esc(main)}</span></td></tr></table>`
  const dated = (): Part => ({ h: f.stamp?.top && f.stamp.main ? stamp(f.stamp.top, f.stamp.main) : '', t: '' })
  const dots = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="border-top:2px dotted ${c.rule};font-size:0;line-height:0;height:20px">&nbsp;</td></tr></table>`
  const photo = (): Part => {
    const src = https(f.photo?.url)
    return src && f.photo ? { h: `<img src="${src}" width="536" alt="${esc(f.photo.alt)}" style="display:block;width:100%;height:auto;border-radius:20px;margin:0 0 20px">`, t: '' } : none
  }
  const row = (it: Item): Part => ({ h: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 4px"><tr><td style="padding:16px 0;border-top:1px solid ${c.hair}">${it.meta ? `<p style="margin:0 0 6px;font:600 13px/1.3 ${FS};color:${c.muted}">${esc(it.meta)}</p>` : ''}${h2(it.title)}<p style="margin:0;font:400 15px/1.5 ${FS};color:${c.body}">${esc(it.line)}</p></td></tr></table>`, t: `${it.title}\n${it.line}` })
  const gap: Part = { h: '<div style="height:12px"></div>', t: '' }
  const small = (x: string): string => `<p style="margin:0 0 6px;font:600 13px/1.3 ${FS};color:${c.muted}">${esc(x)}</p>`

  const spec = ((): { subject: string; parts: Part[] } => {
    switch (type) {
      case 'confirm': {
        const cal = f.calendarUrl && href(f.calendarUrl) !== '#' ? p(`Add the trip to your calendar: ${f.calendarUrl}`, true, `<a href="${href(f.calendarUrl)}" style="color:${c.accent}">Add the trip to your calendar</a>`) : none
        return { subject: f.trip?.title ? `You're going. ${f.trip.title}` : "You're going.", parts: [dated(), label('Booking confirmed'), h1("You're going."), p(`Your bed is yours${name ? `, ${name}` : ''}. We cannot wait to meet you. Here is everything in one place.`), kv(kept([['Trip', f.trip?.title], ['Dates', f.trip?.dates], ['Room', f.trip?.room], ['Meet', f.trip?.meet]])), p('One small thing left: the traveler form. Four minutes, and only your hosts ever see it.'), btn('Fill in the traveler form'), cal] }
      }
      case 'reminder': {
        const days = typeof f.daysToGo === 'number' && f.daysToGo > 0 ? (f.daysToGo === 1 ? '1 day to go' : `${f.daysToGo} days to go`) : 'Almost time'
        // The export draws the QR as table cells, so it shows where images are blocked. The modules come from the send; the
        // export's sample drawing is never used, and with no modules the card is not drawn. A real code has far more cells
        // than the export's 11 by 11 drawing, so each cell is an attribute-only td to keep the letter under a mail client's clip.
        const m = f.qr?.length && f.qr.every((r) => r.length === f.qr!.length) ? f.qr : null
        const px = m ? Math.max(2, Math.round(121 / m.length)) : 0
        const card: Part = m
          ? { h: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;background:${c.card};border-radius:24px"><tr><td align="center" style="padding:24px">${label('Your welcome card').h}${h2(name ? `Welcome, ${name}` : 'Welcome')}<div style="height:12px"></div><table role="presentation" width="${m.length * px + 16}" cellpadding="0" cellspacing="0" bgcolor="#FFFFFF" style="margin:0 auto;border:8px solid #FFFFFF;background:#FFFFFF;font-size:0;line-height:0" aria-label="Your welcome card QR code">${m.map((r) => `<tr>${r.map((on) => `<td width="${px}" height="${px}"${on ? ' bgcolor="#221A16"' : ''}></td>`).join('')}</tr>`).join('')}</table><p style="margin:14px 0 0;font:400 13px/1.4 ${FS};color:${c.muted}">Show this at the station. That is the whole check-in.</p></td></tr></table>`, t: 'Your welcome card\nShow this at the station. That is the whole check-in.' }
          : none
        return { subject: `${days}. What to pack`, parts: [label(days), h1('Pack light. We have got the rest.'), photo(), kv(kept([['Meeting point', f.arrival?.meetingPoint], ['Arrival time', f.arrival?.arrivalTime], ['Who meets you', f.arrival?.whoMeets], ['Pack', f.arrival?.pack]])), card, btn('Open my welcome card')] }
      }
      case 'welcome': {
        const n = f.groupCount ?? 0
        const items = f.items?.length ? f.items : [{ title: 'Meet the group', line: 'First names only. Say where you are coming from and someone will offer a ride.', meta: 'In the group' }]
        const hello = `${name ? `Hi ${name}! ` : ''}${host ? `I'm ${host}, one of your hosts. ` : ''}The trip group is open, so come say hi before you pack.`
        return { subject: 'Meet your group', parts: [f.groupName ? label(f.groupName) : none, h1(n > 1 ? `${count(n)} people have already said hello.` : 'Meet your group.'), p(hello), ...items.map(row), gap, btn('Say hello to the group'), p(`Saving you a seat at the long table.${host ? `\n${host}` : ''}`, true, `Saving you a seat at the long table.${host ? `<br>${esc(host)}` : ''}`)] }
      }
      case 'review': {
        const sign = f.hosts?.trim() || brand.name
        const dear = name ? `Dear ${name},` : 'Hello,'
        const ask = 'The house is quiet without you all. What would you tell someone thinking about coming?'
        const card: Part = { h: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;background:${POSTCARD.paper};border-radius:3px"><tr><td style="padding:22px">${dated().h}<p style="margin:0 0 14px;font:600 22px/1.35 ${FD};color:${POSTCARD.ink}">${esc(dear)}<br>${ask}</p><p style="margin:0;padding-top:12px;border-top:1px solid ${POSTCARD.hair};font:500 13px/1.4 ${FS};color:${POSTCARD.muted}">${esc(sign)}</p></td></tr></table>`, t: `${dear}\n${ask}\n${sign}` }
        return { subject: 'Send us a postcard?', parts: [card, p('Two or three lines is plenty. We share traveler notes as postcards on the site, first name only.'), btn('Write my traveler note')] }
      }
      case 'receipt': {
        const r = f.receipt ?? {}
        const kind = r.kind === 'deposit' ? 'Deposit' : r.kind === 'balance' ? 'Balance' : r.kind === 'gift' ? 'Gift' : 'Payment'
        const subject = `Receipt: ${kind.toLowerCase()}${r.item ? ` for ${r.item}` : ''}`
        const nudge = r.balanceLeft && typeof r.nudgeDays === 'number' && r.nudgeDays > 0 ? `We will nudge you ${r.nudgeDays} days before the rest is due. ` : ''
        return { subject, parts: [label('Receipt'), h1(`${kind} received.`), kv(kept([['Item', r.item], ['Tier', r.tier], ['Paid today', r.paid], ['Balance left', r.balanceLeft], ['Balance due', r.balanceLeft ? r.balanceDue : undefined], ['Date', r.date]])), p(`${nudge}Nothing else to do today, so go daydream a little.`), btn(r.ctaLabel?.trim() || 'View my booking')] }
      }
      case 'post': {
        const items = f.items ?? []
        return { subject: `New field notes from ${brand.name}`, parts: [label('Field notes'), h1(items.length > 1 ? `${count(items.length)} new notes from the road.` : 'A new note from the road.'), ...items.map(row), gap, btn('Read the field notes')] }
      }
      case 'event': {
        const trips = f.trips ?? []
        const one = trips.length === 1
        const spots = (x: Trip): string => (x.left === 0 ? (x.waitlist ? ' Sold out, waitlist open.' : ' Sold out.') : x.left && x.group ? ` ${x.left} of ${x.group} spots left.` : '')
        return { subject: trips.length > 1 ? `${count(trips.length)} new trips are open` : 'A new trip is open', parts: [label('New dates'), h1(trips.length > 1 ? `${count(trips.length)} trips just opened.` : 'A trip just opened.'), photo(), p('You are on the letter, so you get first look.'), ...trips.map((x) => row({ title: x.title, line: `${x.dates}.${spots(x)}`, meta: x.place })), gap, btn(one ? 'See the trip' : 'See the trips')] }
      }
      case 'order': {
        const code = f.gift?.code?.trim()
        const value = f.gift?.value?.trim()
        const card: Part = { h: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;background:${c.card};border-radius:24px"><tr><td style="padding:22px 22px 6px">${stamp('Any', 'trip')}${small('Gift card')}${h2(brand.name)}</td></tr><tr><td style="padding:0 22px">${dots}</td></tr><tr><td style="padding:0 22px 22px">${code ? `<p style="margin:0 0 4px;font:600 13px/1.3 ${FS};color:${c.muted}">Code</p><p style="margin:0;font:700 22px/1.2 'Courier New',Courier,monospace;letter-spacing:.08em;color:${c.strong}">${esc(code)}</p>` : ''}${value ? `<p style="margin:10px 0 0;font:600 16px/1.3 ${FS};color:${c.strong}">Value ${esc(value)}</p>` : ''}</td></tr></table>`, t: ['Gift card', brand.name, code ? `Code: ${code}` : '', value ? `Value ${value}` : ''].filter(Boolean).join('\n') }
        const how = 'Pick any trip, choose a room, and enter the code at checkout. It comes off the room price.'
        return { subject: 'Your gift card is ready', parts: [label('Gift a trip'), h1('One gift card, ready to give.'), card, p(`How to redeem. ${how}`, false, `<strong style="color:${c.strong}">How to redeem.</strong> ${how}`), btn('Send the card to them')] }
      }
      case 'member':
        return { subject: 'Welcome to alumni', parts: [label('Alumni'), h1('You are in. So glad you stayed.'), kv(f.rows ?? []), f.note ? p(f.note) : none, btn('Open the alumni group')] }
      case 'letter': {
        const l = f.letter ?? {}
        const subject = l.issue ? `The ${l.issue} letter` : `The letter from ${brand.name}`
        const paras = (l.paragraphs ?? []).filter((x) => x.trim())
        const last = l.signoff?.trim()
        return { subject, parts: [label(l.issue ? `The letter, ${l.issue}` : 'The letter'), h1(l.title?.trim() || subject), photo(), ...paras.map((x, i) => (last && i === paras.length - 1 ? p(`${x}\n\n${last}`, false, `${esc(x)}<br><br>${esc(last)}`) : p(x))), l.ctaLabel?.trim() ? btn(l.ctaLabel.trim()) : none] }
      }
      case 'inquiry': {
        const said = f.message?.trim()
        const quote: Part = said
          ? { h: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px"><tr><td style="padding:4px 0 4px 18px;border-left:3px solid ${c.rule}">${small('You wrote')}<p style="margin:0;font:400 16px/1.6 ${FS};color:${c.body}">${esc(said)}</p></td></tr></table>`, t: `You wrote\n${said}` }
          : none
        return { subject: 'We got your message', parts: [label('Message received'), h1('We got your message.'), p(`${host ?? 'We'} will write back${f.replyTime ? ` within ${f.replyTime}` : ''}. A real human, promise.`), quote, btn(typeof f.callMinutes === 'number' && f.callMinutes > 0 ? `Book a ${f.callMinutes} minute call instead` : 'Book a call instead')] }
      }
    }
  })()

  const parts = spec.parts.filter((x) => x.h || x.t)
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>${esc(spec.subject)}</title><link rel="stylesheet" href="${FONT_SHEET}"></head><body style="margin:0;padding:0;background:${c.sunken}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${c.sunken}"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${c.canvas};border-radius:24px"><tr><td style="padding:26px 32px 0;font:700 26px/1 ${FD};letter-spacing:-.05em;color:${c.strong}">${esc(brand.name)}</td></tr><tr><td style="padding:14px 32px 0">${dots}</td></tr><tr><td style="padding:10px 32px 26px">${parts.map((x) => x.h).join('')}</td></tr><tr><td style="padding:20px 32px 26px;border-top:1px solid ${c.hair};font:400 13px/1.6 ${FS};color:${c.muted}">Sent by ${esc(brand.name)}<br>${esc(brand.postalLine)}<br><a href="${href(brand.unsubscribeUrl)}" style="color:${c.muted}">Unsubscribe</a> · Made with Frequency</td></tr></table></td></tr></table></body></html>`
  const text = [...parts.map((x) => x.t), `Sent by ${brand.name}`, brand.postalLine, `Unsubscribe: ${brand.unsubscribeUrl}`, 'Made with Frequency'].filter(Boolean).join('\n\n')
  return { subject: spec.subject, html, text }
}
