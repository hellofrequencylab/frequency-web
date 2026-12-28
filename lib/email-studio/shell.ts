import type { EmailRenderLayout } from './render-layout'
// Email Studio (2026) — the themed EMAIL SHELL. Wraps a rendered block body (lib/email-studio/render.ts) in
// the outer email document: the Commons canvas, a centered linen card, a Frequency brand header (wordmark or
// logo image), the body, and a CAN-SPAM footer (physical address + one-click unsubscribe link). Mirrors the
// look of lib/email.ts's `emailShell`, themed and inline-styled. Kept lean to stay well under the Gmail
// 102 KB clip. Pure + framework-free; voice canon (no em dashes in the copy it emits).

import { DEFAULT_EMAIL_COLORS, escapeHtml, type EmailColors } from './render'
import { EMAIL_TAGLINE, PLATFORM_POSTAL_LINE } from './postal'
import { emailType, pickStockHero } from '@/lib/theme/email-type'
import { palette } from '@/lib/theme/palette'

const FONT_STACK = emailType.sans
const DISPLAY_STACK = emailType.display
const SERIF_DISPLAY = "'IM Fell English',Georgia,'Times New Roman',serif"
const SQUARE_DISPLAY = "'Sofia Sans Extra Condensed','Arial Narrow',Impact,sans-serif"

/** The sender BRAND an email document is themed with. Every field optional so a default Frequency-branded
 *  shell renders with no config; the send agent can pass a per-Space brand later. */
export interface EmailBrand {
  /** The wordmark text in the header (default 'frequency'). Used when `logoUrl` is absent. */
  wordmark?: string
  /** An absolute logo image URL. When present it renders instead of the wordmark text. */
  logoUrl?: string
  /** Small uppercase tagline under the wordmark (default EMAIL_TAGLINE). Pass '' to hide. */
  tagline?: string
  /** The physical mailing address shown in the footer (CAN-SPAM). Falls back to the platform postal address. */
  address?: string
  /** The site base URL the header wordmark links to (default the app URL). */
  baseUrl?: string
  /** Palette override (defaults to DEFAULT_EMAIL_COLORS). */
  colors?: EmailColors
  /** Square corners and the condensed caps wordmark: Bold's email (the Bold design system: radius 0, one chamfer, Sofia Sans Extra Condensed).
   *  A mail client cannot cut a 60 degree corner, so the card is plain square. Faces fall back to Arial Narrow and Impact where a client drops web fonts. */
  square?: boolean
  /** The serif wordmark and the petal corner: Wildheart's email. A mail client that drops web fonts shows Georgia, which keeps the same hand. */
  serif?: boolean
  /** EMAIL-225 (D9 "Heading font"): 'sans' sets headings in the body face instead of the display face. */
  headingFont?: 'display' | 'sans'
  /** EMAIL-225 (D9 "Sign-off"): a line or two under every email's words, before the footer ("See you there, Daniel"). */
  signOff?: string
}

/** EMAIL-225: the sign-off paragraph under the body. Escaped; line breaks kept. Empty when there is none. */
function signOffHtml(signOff: string | undefined, colors: EmailColors): string {
  const t = (signOff ?? '').trim().slice(0, 200)
  if (!t) return ''
  return `<p data-fq="fq-p" style="margin:24px 0 0;font-family:${FONT_STACK};font-size:16px;line-height:1.6;color:${colors.text};">${escapeHtml(t).replace(/\n/g, '<br>')}</p>`
}

/** EMAIL-225: the plain-text sign-off, for the text part. */
function signOffText(signOff: string | undefined): string {
  const t = (signOff ?? '').trim().slice(0, 200)
  return t ? `\n\n${t}` : ''
}

const DEFAULT_BASE_URL = 'https://frequencylocal.com'

/** The org's legal identity for the CAN-SPAM footer. Mirrors lib/site.ts ORG_LEGAL_NAME; kept LOCAL so the
 *  email shell stays framework-free (importing lib/site pulls the whole nav registry). */
const ORG_LEGAL_NAME = 'Frequency Labs'

/** The default brand tagline: the one every Frequency shell prints (lib/email-studio/postal.ts). A Space
 *  send can override it. */
const DEFAULT_TAGLINE = EMAIL_TAGLINE

/** The brand + unsubscribe inputs shared by the full shell and the standalone footer builder, so the on-canvas
 *  editor and the sent email read from ONE footer source of truth. */
interface EmailFooterInput {
  /** The one-click unsubscribe URL (required for compliant bulk mail; the send agent supplies it). */
  unsubscribeUrl?: string
  /** The "Manage emails" preference-page URL (the token /manage-emails page for this recipient). Kept
   *  DISTINCT from `unsubscribeUrl` so "Manage emails" opens the preference center, never fires the
   *  one-click opt-out. Absent in the composer preview / test, where the footer falls back to the
   *  tokenless /manage-emails page so the link is never dead. */
  manageUrl?: string
  brand?: EmailBrand
  /** A free Space's campaign carries one quiet "Sent with Frequency" line (ADR-1709, LIVE-751). */
  sentWithFrequency?: boolean
}

interface EmailDocumentShellInput extends EmailFooterInput {
  /** The rendered block body HTML (from renderEmailLayout). */
  body: string
  /** Optional preview / preheader text shown beside the subject in the inbox. */
  preheader?: string
  /** Which stock hero crowns the platform card; unset picks one at random per dispatch. */
  hero?: number
  /** The Plain look (EMAIL-168): a personal note with no brand frame (no wash, header, hero or card). The
   *  legal footer and unsubscribe stay exactly as they are. */
  plain?: boolean
}

/** A hidden preheader: the inbox preview text, then whitespace to stop the client pulling body copy in. */
function preheaderSpan(text: string): string {
  if (!text) return ''
  const filler = '&nbsp;&zwnj;'.repeat(60)
  return `<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${escapeHtml(text)}${filler}</div>`
}

/** The brand HEADER: a wordmark TEXT lockup by default (the Frequency text logo). A per-brand logo IMAGE is
 *  used only when a Space explicitly supplies `logoUrl` — the platform shell and text-wordmark brands stay text. */
function header(brand: EmailBrand, colors: EmailColors, baseUrl: string): string {
  // The platform shell prints the Frequency wordmark image (the member kit's .ap-logo); a Space's own
  // logoUrl replaces it, and a Space with only a name prints that name in the display face.
  const logoUrl = brand.logoUrl ?? (brand.wordmark ? undefined : `${baseUrl.replace(/\/$/, '')}${emailType.wordmark.path}`)
  const alt = brand.wordmark ?? `Frequency, ${DEFAULT_TAGLINE}`
  const inner = logoUrl
    ? `<a href="${escapeHtml(baseUrl)}" style="text-decoration:none;"><img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(alt)}" width="${brand.logoUrl ? 168 : emailType.wordmark.width}" height="${brand.logoUrl ? 30 : emailType.wordmark.height}" data-fq="fq-logo" style="display:block;border:0;width:${brand.logoUrl ? 168 : emailType.wordmark.width}px;height:auto;font-family:${DISPLAY_STACK};font-size:16px;font-weight:600;letter-spacing:0.02em;text-transform:uppercase;color:${colors.heading ?? colors.text};text-decoration:none;"></a>`
    : `<a href="${escapeHtml(baseUrl)}" data-fq="fq-logo" style="font-family:${brand.square ? SQUARE_DISPLAY : brand.serif ? SERIF_DISPLAY : DISPLAY_STACK};font-size:${brand.square ? 24 : brand.serif ? 26 : 18}px;font-weight:${brand.square ? 800 : brand.serif ? 400 : 600};letter-spacing:${brand.square ? '0.005em' : brand.serif ? '0' : '-0.03em'};${brand.square ? 'text-transform:uppercase;' : ''}color:${colors.heading ?? colors.text};text-decoration:none;">${escapeHtml(brand.wordmark ?? 'Frequency')}</a>`
  const tagline = brand.logoUrl || !brand.wordmark ? '' : (brand.tagline ?? '')
  const tag = tagline
    ? `<p data-fq="fq-muted" style="font-family:${DISPLAY_STACK};font-size:11px;font-weight:500;color:${colors.subtle};letter-spacing:0.14em;text-transform:uppercase;line-height:1;margin:6px 0 0;">${escapeHtml(tagline)}</p>`
    : ''
  return `${inner}${tag}`
}

/** The FOOTER: a full, CAN-SPAM-shaped legal footer. Identifies the sender (name + one-line description),
 *  carries a physical mailing address and a dated copyright line, links to the real Privacy / Terms / Help
 *  routes, and keeps a SUBTLE but working unsubscribe link (small, muted). Every string is voice-safe (no em
 *  dashes). Centered, inline-styled, table-safe. */
function footer(input: EmailFooterInput, colors: EmailColors, baseUrl: string): string {
  const brand = input.brand ?? {}
  const base = baseUrl.replace(/\/$/, '')
  const name = escapeHtml(brand.wordmark ?? 'Frequency')
  // One-line description under the name. The tagline field doubles as it; '' hides the line (matches header).
  const desc = brand.tagline === undefined ? DEFAULT_TAGLINE : brand.tagline
  // Physical postal address (CAN-SPAM). A Space send may override with brand.address; else the platform line from
  // lib/email-studio/postal.ts, the one source the plain-text renderers print too (LIVE-728).
  const addr = brand.address ? escapeHtml(brand.address) : escapeHtml(PLATFORM_POSTAL_LINE)
  const year = new Date().getFullYear()
  // PROMINENT links: the marketing/nav row reads in body ink at a clear size so members actually click through.
  const link = (href: string, label: string): string =>
    `<a href="${escapeHtml(href)}" data-fq="fq-foot" style="color:${colors.text};text-decoration:none;font-weight:600;">${label}</a>`
  const sep = `<span data-fq="fq-muted" style="color:${colors.subtle};">&nbsp;&middot;&nbsp;</span>`
  const links = [link(`${base}/privacy`, 'Privacy'), link(`${base}/terms`, 'Terms'), link(`${base}/help`, 'Help')].join(sep)
  // SUBTLE fine print, but the two account links ALWAYS resolve to a live destination. "Unsubscribe" links to
  // the per-recipient one-click token the send injects; "Manage emails" links to the preference page (kept
  // DISTINCT so it opens the preference center, never fires the one-click opt-out). In the composer preview /
  // test send, where no per-recipient token exists, BOTH fall back to the tokenless /manage-emails page (a real
  // page that routes a signed-in member to their preferences) so the footer is never dead. The List-Unsubscribe
  // header still carries the conspicuous inbox control. Both read in muted ink + underline.
  const manageFallback = `${base}/manage-emails`
  const mutedLink = (href: string, label: string): string =>
    `<a href="${escapeHtml(href)}" style="color:${colors.muted};text-decoration:underline;">${label}</a>`
  // The one-click opt-out stays a real, visible, underlined link, set a step smaller and quieter on its own line.
  const fineLink = (href: string, label: string): string =>
    `<a href="${escapeHtml(href)}" style="color:${colors.subtle};text-decoration:underline;">${label}</a>`
  const unsubscribeHref = input.unsubscribeUrl ?? manageFallback
  const manageHref = input.manageUrl ?? manageFallback
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
    <tr><td align="center" data-fq="fq-foot" style="font-family:${FONT_STACK};padding:28px 20px 0;text-align:center;color:${colors.muted};">
      <p style="margin:0 0 2px;font-family:${brand.serif ? SERIF_DISPLAY : DISPLAY_STACK};font-size:${brand.serif ? 17 : 14}px;font-weight:${brand.serif ? 400 : emailType.displayWeight};letter-spacing:${brand.serif ? '0' : '-0.02em'};color:${colors.heading ?? colors.text};" data-fq="fq-strong">${name}</p>
      ${desc ? `<p style="margin:0 0 14px;font-size:13px;line-height:1.6;color:${colors.muted};">${escapeHtml(desc)}</p>` : `<div style="height:14px;line-height:14px;font-size:0;">&nbsp;</div>`}
      <p style="margin:0 0 10px;font-size:13px;line-height:1.6;">${links}</p>
      <p style="margin:0 0 6px;font-size:13px;line-height:1.6;">${mutedLink(manageHref, 'Manage emails')}</p>
      <p style="margin:0 0 12px;font-size:11px;line-height:1.5;">${fineLink(unsubscribeHref, 'Unsubscribe')}</p>
      <p style="margin:0;font-size:12px;color:${colors.subtle};line-height:1.6;">&copy; ${year} ${brand.address ? `${escapeHtml(ORG_LEGAL_NAME)}${sep}` : ''}${addr}</p>
      ${input.sentWithFrequency ? `<p style="margin:10px 0 0;font-size:12px;color:${colors.subtle};line-height:1.6;">Sent with <a href="${escapeHtml(base)}" style="color:${colors.subtle};text-decoration:underline;">Frequency</a>.</p>` : ''}
    </td></tr>
  </table>`
}

/** The standalone legal FOOTER as HTML, sharing ONE source of truth with the sent email (both go through the
 *  same `footer` builder — no fork). The on-canvas editor renders this below its editable block canvas so the
 *  WYSIWYG matches the sent mail; pass a placeholder `unsubscribeUrl` there (the real one-click token is only
 *  injected at send). Palette + base URL come off the brand, defaulting to the platform DAWN shell. */
export function emailFooterHtml(input: EmailFooterInput = {}): string {
  const brand = input.brand ?? {}
  const colors = brand.colors ?? DEFAULT_EMAIL_COLORS
  const baseUrl = brand.baseUrl ?? DEFAULT_BASE_URL
  return footer(input, colors, baseUrl)
}

/** The STOCK HERO row crowning the platform card (emailType.hero): the photo, the wash and the wordmark in
 *  one image. A Space with its own logo or wordmark keeps the text/logo header instead, so '' for it. */
function heroRow(brand: EmailBrand, baseUrl: string, pick?: number): string {
  if (brand.logoUrl || brand.wordmark) return ''
  const hero = pickStockHero(pick)
  if (!hero) return ''
  const origin = baseUrl.replace(/\/$/, '')
  return `<tr><td style="padding:0;line-height:0;"><a href="${escapeHtml(baseUrl)}" style="text-decoration:none;"><img src="${escapeHtml(origin)}${hero.path}" alt="Frequency, ${escapeHtml(DEFAULT_TAGLINE)}" width="${hero.width}" height="${hero.height}" data-fq="fq-hero" style="display:block;border:0;width:100%;max-width:600px;height:auto;border-radius:23px 23px 0 0;"></a></td></tr>`
}

/** The stock hero as a bare, full-width image (no table row), for a surface that frames it itself such as the
 *  editor canvas. '' when the brand has its own header or the design has no hero. `input.hero` pins the pick. */
export function emailHeroHtml(input: EmailFooterInput & { hero?: number } = {}): string {
  const brand = input.brand ?? {}
  if (brand.logoUrl || brand.wordmark) return ''
  const hero = pickStockHero(input.hero)
  if (!hero) return ''
  const baseUrl = (brand.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, '')
  return `<img src="${escapeHtml(baseUrl)}${hero.path}" alt="Frequency, ${escapeHtml(DEFAULT_TAGLINE)}" width="${hero.width}" height="${hero.height}" style="display:block;border:0;width:100%;height:auto;">`
}

/** The brand HEADER html (wordmark/logo + tagline), from the SAME builder the sent email uses — so the
 *  editor preview shows the identical lockup, not a hand-rolled approximation. */
export function emailHeaderHtml(input: EmailFooterInput = {}): string {
  const brand = input.brand ?? {}
  const colors = brand.colors ?? DEFAULT_EMAIL_COLORS
  const baseUrl = brand.baseUrl ?? DEFAULT_BASE_URL
  return header(brand, colors, baseUrl)
}

/**
 * Compose the full themed email HTML document from a rendered body. Fail-safe: an empty body still yields a
 * valid, minimal document. Inline styles only; single centered 600px card on the DAWN canvas.
 */
export function emailDocumentShell(input: EmailDocumentShellInput): string {
  const brand = input.brand ?? {}
  const colors = brand.colors ?? DEFAULT_EMAIL_COLORS
  const baseUrl = brand.baseUrl ?? DEFAULT_BASE_URL
  const fonts = emailType.stylesheet
    ? `<!--[if !mso]><!--><link rel="stylesheet" href="${emailType.stylesheet}"><!--<![endif]-->`
    : ''
  // The pastel wash belongs to the platform page; a Space with its own palette gets its plain canvas.
  const plain = input.plain === true
  const canvas = plain ? colors.surface : colors.canvas
  const platformWash = !plain && colors.canvas === DEFAULT_EMAIL_COLORS.canvas ? emailType.wash : ''
  const hero = plain ? '' : heroRow(brand, baseUrl, input.hero)
  const cardStyle = plain
    ? `padding:0;font-family:${FONT_STACK};`
    : `background:${colors.surface};border:1px solid ${colors.border};border-radius:${brand.square ? '0' : brand.serif ? '24px 24px 6px 24px' : '24px'};padding:0;overflow:hidden;font-family:${FONT_STACK};${emailType.cardShadow ? `box-shadow:${emailType.cardShadow};` : ''}`
  // The night room (docs/EMAIL-LAYOUT.md): every colour the light layout sets inline is re-set here under
  // prefers-color-scheme for the clients that honour it (Apple Mail, iOS Mail, the Outlook apps). The
  // values are the platform's; a Space's brand accent stays its own in the light layout only.
  const night = `@media (prefers-color-scheme:dark){
body,[data-fq=fq-bg]{background:${palette.emailNightCanvas}!important}
[data-fq=fq-card],[data-fq=fq-panel]{background:${palette.emailNightSurface}!important;border-color:${palette.emailNightBorder}!important}
[data-fq=fq-h1],[data-fq=fq-strong],[data-fq=fq-logo]{color:${palette.emailNightStrong}!important}
img[data-fq=fq-logo][src="${DEFAULT_BASE_URL}${emailType.wordmark.path}"]{filter:brightness(0) invert(1)!important}
[data-fq=fq-p],[data-fq=fq-body]{color:${palette.emailNightBody}!important}
[data-fq=fq-muted],[data-fq=fq-foot],[data-fq=fq-foot] a,[data-fq=fq-foot] p:not([data-fq]){color:${palette.emailNightMuted}!important}
[data-fq=fq-rule]{border-color:${palette.emailNightBorder}!important}
[data-fq=fq-btn]{background:${palette.emailNightAction}!important;background-image:none!important;box-shadow:none!important}
[data-fq=fq-btn] a{color:${palette.emailNightOnAction}!important}
[data-fq=fq-bg]{background-image:none!important}
[data-fq=fq-link]{color:${palette.emailNightLink}!important}
}`
  const doc = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">${fonts}<style>
body{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
@media only screen and (max-width:620px){[data-fq=fq-wrap]{padding:0 0 24px!important}[data-fq=fq-head]{padding-top:20px!important}[data-fq=fq-card]{border-radius:0!important;border-left:0!important;border-right:0!important;box-shadow:none!important}[data-fq=fq-hero]{border-radius:0!important}[data-fq=fq-body]{padding:28px 22px 26px!important}}
${night}
</style></head>
<body data-fq="fq-bg" style="margin:0;padding:0;background:${canvas};">
  ${preheaderSpan(input.preheader ?? '')}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" data-fq="fq-bg" style="width:100%;border-collapse:collapse;background:${canvas};${platformWash ? `background-image:${platformWash};` : ''}">
    <tr><td align="center" data-fq="fq-wrap" style="padding:36px 0 48px;">
      <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:collapse;">
        ${hero || plain ? '' : `<tr><td data-fq="fq-head" style="padding:0 20px 22px;text-align:left;">${header(brand, colors, baseUrl)}</td></tr>`}
        <tr><td data-fq="${plain ? 'fq-plain' : 'fq-card'}" style="${cardStyle}">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
            ${hero}
            <tr><td data-fq="fq-body" style="padding:${plain ? '8px 24px 24px' : '40px 40px 32px'};font-family:${FONT_STACK};">
          ${input.body}${signOffHtml(brand.signOff, colors)}
            </td></tr>
          </table>
        </td></tr>
        <tr><td>${footer(input, colors, baseUrl)}</td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`
  // EMAIL-225: a Space that sets its headings in the body face gets every display face swapped for it.
  return brand.headingFont === 'sans' ? doc.split(DISPLAY_STACK).join(FONT_STACK) : doc
}

// ── compileEmailDoc: render + shell in one call ─────────────────────────────────────────────────────────

import { audienceLineHtml, plainTextBodyHtml, renderEmailLayout, type RenderEmailOptions } from './render'
import type { EmailDoc } from './types'

interface CompileEmailOptions extends RenderEmailOptions {
  brand?: EmailBrand
  unsubscribeUrl?: string
  /** The "Manage emails" preference-page URL for this recipient (see EmailFooterInput.manageUrl). */
  manageUrl?: string
  /** See EmailFooterInput.sentWithFrequency. */
  sentWithFrequency?: boolean
  /** The Plain look (EMAIL-168): no brand frame, the same footer. EMAIL-192 carries it to the block send. */
  plain?: boolean
}

/**
 * Convenience: render an EmailDoc's layout and wrap it in the themed shell, returning the send-ready HTML +
 * text plus the doc's subject + preheader. Merge tags are NOT applied here (run applyMergeTags at send time
 * per recipient). Pure + fail-safe.
 */
export function compileEmailDoc(
  doc: Omit<EmailDoc, 'layout'> & { layout: EmailRenderLayout },
  opts: CompileEmailOptions = {},
): { html: string; text: string; subject: string; preheader: string } {
  const { html: body, text } = renderEmailLayout(doc.layout, opts)
  const html = emailDocumentShell({
    body,
    preheader: doc.preheader,
    unsubscribeUrl: opts.unsubscribeUrl,
    manageUrl: opts.manageUrl,
    brand: opts.brand,
    sentWithFrequency: opts.sentWithFrequency,
    plain: opts.plain,
  })
  const footerLines: string[] = []
  if (opts.unsubscribeUrl) footerLines.push(`Unsubscribe: ${opts.unsubscribeUrl}`)
  if (opts.manageUrl) footerLines.push(`Manage emails: ${opts.manageUrl}`)
  if (opts.sentWithFrequency) footerLines.push('Sent with Frequency.')
  footerLines.push(opts.brand?.address || PLATFORM_POSTAL_LINE)
  const footerText = footerLines.length ? `\n\n---\n${footerLines.join('\n')}` : ''
  return { html, text: `${text}${signOffText(opts.brand?.signOff)}${footerText}`, subject: doc.subject, preheader: doc.preheader }
}

interface PlainTextEmailOptions extends EmailFooterInput {
  /** One muted line under the body saying why the reader got the email. */
  audienceLine?: string
  preheader?: string
  /** The Plain look (EMAIL-168): no brand frame, same footer. */
  plain?: boolean
}

/**
 * A plain-text body as a send-ready branded email (EMAIL-024): the Studio shell (wordmark or the Space's
 * logo, the palette, the CAN-SPAM footer with the unsubscribe and manage links, the "Sent with Frequency"
 * line on a free Space) around escaped paragraphs. The text part carries the body, the unsubscribe URL and
 * the postal line. The seven plain-text senders (Space campaigns, drips, the event broadcast, Studio
 * campaigns, nurture, automations, the agent) used to each hand-roll a `#333` template with no doctype,
 * wordmark or address line; this is the one render they share. PURE.
 */
export function plainTextEmail(body: string, opts: PlainTextEmailOptions = {}): { html: string; text: string } {
  const colors = opts.brand?.colors ?? DEFAULT_EMAIL_COLORS
  const html = emailDocumentShell({
    body: `${plainTextBodyHtml(body, colors)}${audienceLineHtml(opts.audienceLine ?? '', colors)}`,
    preheader: opts.preheader,
    unsubscribeUrl: opts.unsubscribeUrl,
    manageUrl: opts.manageUrl,
    brand: opts.brand,
    sentWithFrequency: opts.sentWithFrequency,
    plain: opts.plain,
  })
  const footerLines: string[] = []
  if (opts.unsubscribeUrl) footerLines.push(`Unsubscribe: ${opts.unsubscribeUrl}`)
  if (opts.manageUrl) footerLines.push(`Manage emails: ${opts.manageUrl}`)
  if (opts.sentWithFrequency) footerLines.push('Sent with Frequency.')
  footerLines.push(opts.brand?.address || PLATFORM_POSTAL_LINE)
  return { html, text: `${(body ?? '').trim()}${signOffText(opts.brand?.signOff)}\n\n---\n${footerLines.join('\n')}` }
}
