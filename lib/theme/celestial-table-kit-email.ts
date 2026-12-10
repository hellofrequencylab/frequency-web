// THE CELESTIAL TABLE THEME'S ELEVEN EMAILS (code id `celestial-table`): confirm, reminder, welcome, review, receipt, post,
// event, order, member, letter (moon notes) and inquiry. Built line for line from the Claude Design export's KitEmails
// template (components/KitEmails/preview.html and its `.ct-em` rules in components/bundle.css): a parchment page, the open
// badge with a small kind label beside it over one hairline, ONE panel (the lighter card; the soft panel carries the season's
// accent as a rule along its top; the moon-notes panel is the night band) holding the eyebrow, the heading with its italic
// accent phrase, a muted line, an optional date tile, rows or a quote, and the season-accent pill button; then the footer.
// PURE: no React, no Supabase, no Next, so the catalog, a test and a render script read it the same way.
//
// EMAIL-SAFE BY CONSTRUCTION: nested tables, inline styles and bgcolor attributes; every colour is a literal from the
// export's tokens.css and its seasonal accent (a mail client cannot resolve a CSS variable). The badge is the export's own
// open badge rendered to PNG (public/sites/celestial-table/logos/celestial-table-badge-open.png), since mail clients drop SVG.
// Fraunces and Outfit are named first and every stack ends in a system face.
//
// The accent follows the season like the site: a send names the season of the feast it is about (winter by default). The
// moon-notes letter reads today's sky with the export's own code. The defaults are the design's own words with its sample
// people, counts, items and dates taken out; a send hands in the real facts.
//
// THEME FENCE: a private theme. Its letters belong to the `celestial-table` Space and reach it through the catalog and the
// senders only.
import { celestialTableSky } from '@/lib/sites/celestial-table-sky'

export const CT_EMAIL_TYPES = ['booking-confirmation', 'reminder', 'welcome', 'review-request', 'receipt', 'post', 'event', 'order', 'member', 'newsletter', 'inquiry'] as const
type CtEmailType = (typeof CT_EMAIL_TYPES)[number]
type Season = 'spring' | 'summer' | 'autumn' | 'winter'

/** Parchment, from the export's tokens.css; the night band and its inks for the moon-notes panel. */
const C = {
  page: '#F1E5CD', card: '#FBF2E1', ink: '#2E2213', muted: '#64533B', line: '#C6A878', onAccent: '#F5F0E5',
  band: '#151A2B', onBand: '#F1E9D8', onBandMuted: '#B8AB92',
} as const
/** The seasonal accent (bundle.css SEASONAL ACCENT): the day ink and the lighter ink it takes on the night band. */
const SEASON: Record<Season, { accent: string; night: string }> = {
  spring: { accent: '#4D6B3C', night: '#9CBC82' },
  summer: { accent: '#7A5C00', night: '#E8C25A' },
  autumn: { accent: '#9A4120', night: '#E08A62' },
  winter: { accent: '#2F3A63', night: '#9DAEE8' },
}

const DISPLAY = "Fraunces,Georgia,'Times New Roman',serif"
const LABEL = "Outfit,'Helvetica Neue',Arial,sans-serif"
const BADGE = 'https://frequencylocal.com/sites/celestial-table/logos/celestial-table-badge-open.png'

/** Who the email is from. */
export interface CtEmailBrand {
  name: string
  /** The footer: the postal line the law asks for, the Space's site, and the unsubscribe (or "change how often") link. */
  postalLine: string
  siteUrl: string
  unsubscribeUrl: string
}

interface Row { label: string; value: string }

/** The Space's own facts for a send. Every field is optional. */
interface CtEmailFacts {
  /** The heading (plain words; the design's sample names are not defaults). */
  title?: string
  lead?: string
  /** Labelled rows (receipt, order). */
  rows?: Row[]
  /** A quoted line (the inquiry's message). */
  quote?: string
  /** A feast's date (stored wall clock as UTC parts): drawn as the date tile, never with a time. */
  date?: string
  /** The season of the feast the letter is about: the accent. Winter when not given. */
  season?: Season
  ctaUrl?: string
  ctaLabel?: string
}

type Panel = 'card' | 'soft' | 'night'
interface Spec { kind: string; head: string; panel: Panel; eyebrow?: string; title: string; em?: string; lead: string; rows: Row[]; quote?: string; cta?: string; secondary?: string; ctaStyle?: 'primary' | 'secondary' }

function spec(type: CtEmailType, f: CtEmailFacts): Spec {
  const rows = f.rows ?? []
  // A send's own heading replaces the design's two-part one.
  const t = (title: string, em?: string) => (f.title ? { title: f.title } : { title, em })
  switch (type) {
    case 'booking-confirmation': return { kind: 'Confirm · seat saved', head: 'Your seat', panel: 'card', ...t('You have a seat.'), lead: f.lead ?? 'Your host sends the address two days before.', rows: [], cta: 'Add to calendar' }
    case 'reminder': return { kind: 'Reminder', head: 'Tomorrow', panel: 'soft', eyebrow: 'Tomorrow', ...t('Your feast is', 'tomorrow.'), lead: f.lead ?? 'Come as you are. Bring nothing but an appetite.', rows: [], cta: 'I am coming', secondary: 'I cannot make it' }
    case 'welcome': return { kind: 'Welcome', head: 'Welcome', panel: 'card', eyebrow: 'Welcome to the table', ...t('Come for dinner.', 'Stay for the people.'), lead: f.lead ?? 'Twelve feasts a year, the same small table. Here is how the next one works.', rows: [], cta: 'See the next feast' }
    case 'review-request': return { kind: 'Review · after the feast', head: 'Thank you', panel: 'card', ...t('Thank you for sitting with us.'), lead: f.lead ?? 'One line: what are you carrying forward from last night?', rows: [], cta: 'Write one line' }
    case 'receipt': return { kind: 'Receipt', head: 'Receipt', panel: 'card', ...t('Receipt for your seat'), lead: f.lead ?? 'Change of plans? Transfer your seat up to 72 hours before.', rows }
    case 'post': return { kind: 'Post · from the table', head: 'A note', panel: 'card', eyebrow: 'From the table', ...t('A note from the table'), lead: f.lead ?? 'A few answers, shared with permission.', rows: [], cta: 'Read the note', ctaStyle: 'secondary' }
    case 'event': return { kind: 'Event · the next feast', head: 'Next feast', panel: 'card', eyebrow: 'Next at the table', ...t('The next feast'), lead: f.lead ?? 'Twelve seats at one long table.', rows: [], cta: 'Save a seat' }
    case 'order': return { kind: 'Order', head: 'Your order', panel: 'card', ...t('Your order is on its way'), lead: f.lead ?? '', rows }
    case 'member': return { kind: 'Member · the year', head: 'Your year', panel: 'soft', eyebrow: 'Your seat, all year', ...t('Welcome to', 'your table.'), lead: f.lead ?? 'Twelve feasts with the same people.', rows: [], cta: 'Meet your table' }
    case 'newsletter': {
      // The export's moon note: today's phase as the eyebrow and its reading as the heading.
      const s = celestialTableSky.sky(new Date())
      return { kind: 'Letter · moon notes', head: 'Moon notes', panel: 'night', eyebrow: `${s.phaseName} in ${s.moonSignName}`, ...t(s.phaseReading), lead: f.lead ?? '', rows: [], cta: 'Save a seat', ctaStyle: 'secondary' }
    }
    case 'inquiry': return { kind: 'Inquiry', head: 'We got your note', panel: 'card', ...t('We got your note.'), lead: f.lead ?? 'A host replies within a few days.', rows, quote: f.quote }
  }
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const href = (u: string | undefined): string => (u && /^(https:\/\/|mailto:)/i.test(u) ? esc(u) : '#')
// Stored starts are the wall clock written as UTC parts (lib/time/zone.ts), so they are read back in UTC.
const MON = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' })
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', day: 'numeric' })
const WKD = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' })

interface CtEmail { subject: string; html: string; text: string }

export function celestialTableKitEmail(type: CtEmailType, brand: CtEmailBrand, facts: CtEmailFacts = {}): CtEmail {
  const sp = spec(type, facts)
  const sea = SEASON[facts.season ?? 'winter']
  const night = sp.panel === 'night'
  const ink = night ? C.onBand : C.ink
  const soft = night ? C.onBandMuted : C.muted
  const accentText = night ? sea.night : sea.accent
  const T = (inner: string, style = '', width = ' width="100%"') => `<table role="presentation"${width} cellpadding="0" cellspacing="0"${style ? ` style="${style}"` : ''}>${inner}</table>`
  const at = facts.date ? new Date(facts.date) : null
  const dated = at && !Number.isNaN(at.getTime()) ? at : null
  const dateTile = dated
    ? `<tr><td style="padding:0 0 14px">${T(`<tr><td align="center" bgcolor="${C.page}" style="background:${C.page};border:1px solid ${C.line};border-radius:12px;padding:6px 0;width:64px;font-family:${LABEL};font-size:11px;line-height:14px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:${C.muted}">${esc(MON.format(dated))}<div style="font-family:${DISPLAY};font-size:30px;line-height:32px;font-style:italic;font-weight:500;letter-spacing:0;text-transform:none;color:${sea.accent}">${esc(DAY.format(dated))}</div>${esc(WKD.format(dated))}</td></tr>`, '', ' width="64"')}</td></tr>`
    : ''
  const eyebrow = sp.eyebrow ? `<tr><td style="padding:0 0 12px;font-family:${LABEL};font-size:12px;line-height:16px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:${accentText}">${esc(sp.eyebrow)}</td></tr>` : ''
  const heading = `<tr><td><h1 style="margin:0;font-family:${DISPLAY};font-size:32px;line-height:35px;font-weight:560;color:${ink}">${esc(sp.title)}${sp.em ? ` <em style="font-style:italic;color:${accentText}">${esc(sp.em)}</em>` : ''}</h1></td></tr>`
  const lead = sp.lead ? `<tr><td style="padding:14px 0 0;font-family:${DISPLAY};font-size:18px;line-height:28px;color:${soft}">${esc(sp.lead)}</td></tr>` : ''
  const rowsHtml = sp.rows.length
    ? `<tr><td style="padding:14px 0 0">${T(sp.rows.map((r) => `<tr><td style="padding:10px 0;border-bottom:1px solid ${C.line};font-family:${LABEL};font-size:16px;line-height:24px;color:${ink}">${esc(r.label)}</td><td align="right" style="padding:10px 0;border-bottom:1px solid ${C.line};font-family:${LABEL};font-size:16px;line-height:24px;color:${soft}">${esc(r.value)}</td></tr>`).join(''))}</td></tr>`
    : ''
  const quote = sp.quote ? `<tr><td style="padding:14px 0 0">${T(`<tr><td style="padding:2px 0 2px 14px;border-left:2px solid ${sea.accent};font-family:${DISPLAY};font-size:20px;line-height:28px;font-style:italic;color:${ink}">“${esc(sp.quote)}”</td></tr>`)}</td></tr>` : ''
  const label = facts.ctaLabel ?? sp.cta
  const primary = sp.ctaStyle !== 'secondary'
  const pill = (text: string, url: string, filled: boolean) => filled
    ? `<td bgcolor="${sea.accent}" style="background:${sea.accent};border-radius:999px"><a href="${href(url)}" style="display:inline-block;padding:13px 26px;font-family:${LABEL};font-size:16px;line-height:20px;font-weight:500;color:${C.onAccent};text-decoration:none">${esc(text)} &rarr;</a></td>`
    : `<td style="border:1.5px solid ${night ? C.onBandMuted : C.line};border-radius:999px"><a href="${href(url)}" style="display:inline-block;padding:12px 24px;font-family:${LABEL};font-size:16px;line-height:20px;font-weight:500;color:${ink};text-decoration:none">${esc(text)}</a></td>`
  const button = label
    ? `<tr><td style="padding:22px 0 0">${T(`<tr>${pill(label, facts.ctaUrl ?? brand.siteUrl, primary)}${sp.secondary ? `<td width="10"></td>${pill(sp.secondary, facts.ctaUrl ?? brand.siteUrl, false)}` : ''}</tr>`, '', '')}</td></tr>`
    : ''
  const panelBg = night ? C.band : C.card
  const panelEdge = sp.panel === 'soft' ? `border-top:3px solid ${sea.accent};` : night ? '' : `border:1px solid ${C.line};`
  const panel = T(`<tr><td style="padding:28px">${T(dateTile + eyebrow + heading + lead + rowsHtml + quote + button)}</td></tr>`, `background:${panelBg};${panelEdge}border-radius:16px`)
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(sp.kind)}</title></head><body style="margin:0;padding:0;background:${C.page}">${T(`<tr><td align="center" style="padding:28px 12px">${T(
    `<tr><td style="padding:0 0 16px;border-bottom:1px solid ${C.line}">${T(`<tr><td><img src="${BADGE}" width="84" height="84" alt="${esc(brand.name)}" style="display:block;border:0"></td><td align="right" style="font-family:${LABEL};font-size:14px;line-height:18px;font-weight:500;color:${C.muted}">${esc(sp.head)}</td></tr>`)}</td></tr>` +
    `<tr><td style="padding:20px 0 0">${panel}</td></tr>` +
    `<tr><td style="padding:20px 0 0;font-family:${LABEL};font-size:13px;line-height:20px;color:${C.muted}">You get this because you saved a seat at ${esc(brand.name)}. <a href="${href(brand.unsubscribeUrl)}" style="color:${sea.accent}">Change how often</a><br>${esc(brand.name)} is a Frequency Program. ${esc(brand.postalLine)}</td></tr>`,
    'width:100%;max-width:600px', ' width="600"')}</td></tr>`, `background:${C.page}`)}</body></html>`
  const text = [
    sp.eyebrow ?? '',
    sp.em ? `${sp.title} ${sp.em}` : sp.title,
    dated ? `${WKD.format(dated)}, ${MON.format(dated)} ${DAY.format(dated)}.` : '',
    sp.lead,
    ...sp.rows.map((r) => `${r.label}: ${r.value}`),
    sp.quote ? `"${sp.quote}"` : '',
    label ? `${label}: ${facts.ctaUrl ?? brand.siteUrl}` : '',
    `${brand.name} · ${brand.postalLine}`,
    `Change how often: ${brand.unsubscribeUrl}`,
  ].filter(Boolean).join('\n\n')
  return { subject: (sp.em ? `${sp.title} ${sp.em}` : sp.title).replace(/\.$/, ''), html, text }
}
