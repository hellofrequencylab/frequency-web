// OUTREACH GMAIL SENDER, THE PURE HALF (EMAIL-107, owner 2026-12-08).
//
// Founder cold outreach (the personal drip steps of the root Frequency Space) moves OFF Resend, whose
// policy bans scraped lists, onto Google Workspace inboxes on a separate domain (findafreq.com). Each inbox
// is a row in outreach_mailboxes. This module holds the rules the sender and the reply sync share, with no
// IO and no framework so the tests run them directly:
//
//   - the warm-up ramp: a new inbox sends 5 a day in week 1, 10 in week 2, 20 in week 3, then 30, never
//     more than its own daily_cap;
//   - the pick: the inbox with the most room left today, so sends rotate across inboxes;
//   - the raw RFC 2822 message the Gmail API takes (plain text, base64url);
//   - the reading of an inbound Gmail message (headers, plain body, is it a bounce).
//
// The IO halves: lib/comms/gmail-api.ts (Google calls), lib/comms/outreach-mailboxes.ts (the table), and
// the drip runner (lib/spaces/drip-runner.ts), which sends through here only when OUTREACH_GMAIL_ENABLED
// is on.

import { HOME_TZ } from '@/lib/time/home-zone'

/** The ramp, in sends a day, by week since warm-up started. Week 4 on is the last entry. */
export const OUTREACH_RAMP = [5, 10, 20, 30] as const
/** The highest daily cap an inbox can carry, whatever its row says. Cold mail above this per inbox is what
 *  gets a Workspace domain flagged. The column's check constraint agrees. */
export const OUTREACH_MAILBOX_CAP_MAX = 50

/** EMAIL-109: an inbox's health over the last OUTREACH_HEALTH_WINDOW_DAYS days. Too many permanent bounces
 *  is the first thing that gets a Workspace domain flagged, so an inbox past the line stops sending (active
 *  goes false) until someone looks. The line: at least OUTREACH_BOUNCE_PAUSE_MIN bounces AND more than
 *  OUTREACH_BOUNCE_PAUSE_RATE of its sends. The minimum keeps one or two bounces in week one (5 sends a day)
 *  from pausing a healthy inbox; the rate sits above the 2% bounce budget cold senders aim for. */
export const OUTREACH_HEALTH_WINDOW_DAYS = 14
export const OUTREACH_BOUNCE_PAUSE_MIN = 3
export const OUTREACH_BOUNCE_PAUSE_RATE = 0.04

/** True when an inbox's recent bounces cross the pause line. A count that cannot be trusted (negative, not
 *  finite) never pauses: the read fault is reported elsewhere, and a false pause would silently stop outreach. */
export function outreachMailboxUnhealthy(input: { sent: number; bounced: number }): boolean {
  const { sent, bounced } = input
  if (!Number.isFinite(sent) || !Number.isFinite(bounced) || sent < 0 || bounced < 0) return false
  return bounced >= OUTREACH_BOUNCE_PAUSE_MIN && bounced > Math.max(sent, bounced) * OUTREACH_BOUNCE_PAUSE_RATE
}

/** EMAIL-109: the domain part of an address, lowercased, or '' when it has none. */
export function emailDomain(address: string): string {
  const at = (address ?? '').lastIndexOf('@')
  return at < 0 ? '' : address.slice(at + 1).trim().toLowerCase().replace(/\.$/, '')
}

/** One inbox, as the pick reads it. */
export interface OutreachMailboxSlot {
  id: string
  address: string
  displayName: string | null
  warmupStartedOn: string | null
  dailyCap: number
  /** Sends counted today (Pacific). A count stamped on an older day reads as 0. */
  sentToday: number
}

/** The Pacific calendar date (YYYY-MM-DD) of `now`: where an inbox's day starts and ends. */
export function pacificDate(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: HOME_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** Whole days from `from` to `to`, both YYYY-MM-DD. NaN when either is not a date. */
function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`)
  const b = Date.parse(`${to}T00:00:00Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN
  return Math.round((b - a) / 86_400_000)
}

/** The warm-up day `today` is for an inbox (1 on the day warm-up starts). 0 before it starts or when no
 *  start date is set: an inbox with no warm-up date has not started and sends nothing. */
export function outreachRampDay(warmupStartedOn: string | null | undefined, today: string): number {
  if (!warmupStartedOn) return 0
  const d = daysBetween(warmupStartedOn.slice(0, 10), today)
  if (!Number.isFinite(d) || d < 0) return 0
  return d + 1
}

/** Today's cap for one inbox: the smaller of its daily_cap and the ramp for its warm-up day. 0 when warm-up
 *  has not started. Pure. */
export function outreachCapToday(warmupStartedOn: string | null | undefined, dailyCap: unknown, today: string): number {
  const day = outreachRampDay(warmupStartedOn, today)
  if (day < 1) return 0
  const week = Math.min(Math.floor((day - 1) / 7), OUTREACH_RAMP.length - 1)
  const ramp = OUTREACH_RAMP[week]
  const n = typeof dailyCap === 'number' && Number.isFinite(dailyCap) ? Math.floor(dailyCap) : OUTREACH_RAMP[OUTREACH_RAMP.length - 1]
  const cap = Math.max(0, Math.min(n, OUTREACH_MAILBOX_CAP_MAX))
  return Math.min(cap, ramp)
}

/** Room left today for one inbox. Never negative. */
function outreachRoomToday(slot: OutreachMailboxSlot, today: string): number {
  return Math.max(0, outreachCapToday(slot.warmupStartedOn, slot.dailyCap, today) - Math.max(0, Math.floor(slot.sentToday || 0)))
}

/**
 * Which inbox sends next. A follow-up names the inbox its thread started on (`preferred`): it goes from that
 * one when it is in the list, or waits ('full') when that inbox has no room today, so a thread never jumps
 * inboxes mid-conversation. Otherwise the inbox with the most room left wins (ties: fewer sent today, then
 * the address), which rotates sends across inboxes as they fill. Null when nothing has room. Pure.
 */
export function pickOutreachMailbox(
  slots: readonly OutreachMailboxSlot[],
  today: string,
  preferred?: string | null,
): OutreachMailboxSlot | 'full' | null {
  const want = preferred?.trim().toLowerCase()
  if (want) {
    const own = slots.find((s) => s.address.toLowerCase() === want)
    if (own) return outreachRoomToday(own, today) > 0 ? own : 'full'
  }
  const open = slots.filter((s) => outreachRoomToday(s, today) > 0)
  if (open.length === 0) return null
  return [...open].sort(
    (a, b) =>
      outreachRoomToday(b, today) - outreachRoomToday(a, today) ||
      a.sentToday - b.sentToday ||
      a.address.localeCompare(b.address),
  )[0]
}

/** Total sends all inboxes can make today. */
export function outreachCapacityToday(slots: readonly OutreachMailboxSlot[], today: string): number {
  return slots.reduce((sum, s) => sum + outreachCapToday(s.warmupStartedOn, s.dailyCap, today), 0)
}

/** EMAIL-113: how many days an inbox counts as "new" for the send order: warm-up weeks 1 and 2. */
const OUTREACH_WARMUP_PRIORITY_DAYS = 14

/** EMAIL-113: true while any inbox is in its first two warm-up weeks (ramp day 1 to 14) today. Real replies
 *  are the strongest trust signal a new inbox can earn, so those weeks go first to the people most likely to
 *  answer. Pure. */
export function outreachWarmupOrderingActive(
  slots: readonly Pick<OutreachMailboxSlot, 'warmupStartedOn'>[],
  today: string,
): boolean {
  return slots.some((s) => {
    const day = outreachRampDay(s.warmupStartedOn, today)
    return day >= 1 && day <= OUTREACH_WARMUP_PRIORITY_DAYS
  })
}

/** EMAIL-113: who a new inbox writes to first. 0 = opened or clicked Frequency mail before, 1 = on Daniel's
 *  personal list (contacts.source 'import'), 2 = everyone else (FlowWeb leads, listed events). Lower goes
 *  first. Pure. */
export function warmupSendPriority(facts: { engaged: boolean; personalList: boolean }): 0 | 1 | 2 {
  if (facts.engaged) return 0
  if (facts.personalList) return 1
  return 2
}

/** EMAIL-113: a stable re-order of due rows by warmupSendPriority, so within one tier the earlier due row
 *  still goes first. Returns a new array. Pure. */
export function orderByWarmupPriority<T>(rows: readonly T[], priorityOf: (row: T) => number): T[] {
  return rows
    .map((row, i) => ({ row, i, p: priorityOf(row) }))
    .sort((a, b) => a.p - b.p || a.i - b.i)
    .map((x) => x.row)
}

/** EMAIL-112: one inbox as the Automations panel shows it. */
export interface OutreachInboxView {
  id: string
  address: string
  domain: string
  /** Warm-up week (1 on the first 7 days), or 0 before warm-up starts. */
  warmupWeek: number
  warmupDay: number
  capToday: number
  sentToday: number
  /** Permanent bounces in the last OUTREACH_HEALTH_WINDOW_DAYS days; null when they could not be read. */
  bounces14d: number | null
  sent14d: number | null
  state: 'active' | 'paused' | 'not_started'
  /** Plain words: why it is paused or not started. Null while it sends. */
  why: string | null
  /** EMAIL-223 (D9 "See the 6 addresses"): the addresses that bounced lately, for a paused inbox. */
  bounced?: string[]
}

/** EMAIL-112: the panel row for one inbox. The table keeps no pause reason, so it is read back from the
 *  facts: an inactive inbox past the bounce line was paused by the bounce guard (EMAIL-109); one with no
 *  warm-up date has not started; any other inactive inbox was turned off by a person. Pure. */
export function outreachInboxView(
  row: { id: string; address: string; active: boolean; warmupStartedOn: string | null; dailyCap: number; sentToday: number },
  health: { sent: number; bounced: number } | null,
  today: string,
): OutreachInboxView {
  const day = outreachRampDay(row.warmupStartedOn, today)
  const base = {
    id: row.id,
    address: row.address,
    domain: emailDomain(row.address),
    warmupWeek: day < 1 ? 0 : Math.floor((day - 1) / 7) + 1,
    warmupDay: day,
    capToday: outreachCapToday(row.warmupStartedOn, row.dailyCap, today),
    sentToday: Math.max(0, Math.floor(row.sentToday || 0)),
    bounces14d: health ? health.bounced : null,
    sent14d: health ? health.sent : null,
  }
  if (!row.warmupStartedOn || day < 1) {
    return { ...base, state: row.active ? 'not_started' : 'paused', why: row.warmupStartedOn ? 'Warm-up starts on a later day.' : 'No warm-up start date yet, so it sends nothing.' }
  }
  if (row.active) return { ...base, state: 'active', why: null }
  if (health && outreachMailboxUnhealthy(health)) {
    // EMAIL-223 (D9): the canvas words. How many bounced of how many, against the line, and what to do next.
    const per100 = Math.max(1, Math.round(OUTREACH_BOUNCE_PAUSE_RATE * 100))
    return { ...base, state: 'paused', why: `Paused. ${health.bounced} of ${Math.max(health.sent, health.bounced)} emails bounced in ${OUTREACH_HEALTH_WINDOW_DAYS} days, over the limit of ${per100} in 100. Clean the list, then turn it back on.` }
  }
  return { ...base, state: 'paused', why: 'Turned off by a person.' }
}

// ── The raw message ────────────────────────────────────────────────────────────────────────────────

/** base64url (no padding), the encoding Gmail's `raw` field takes. */
export function base64Url(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** A header value on one line: CR, LF and every other control character become a space (a line break in a
 *  value is header injection; a NUL or other control is refused by some relays). */
function oneLine(v: string): string {
  return String(v ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim()
}

const NON_ASCII = /[^\x20-\x7e]/

/** RFC 2047 encoded words for a non-ASCII value; ASCII passes as it is. Each word stays within the 75-character
 *  limit (at most 45 UTF-8 bytes, never splitting a character) and words are folded onto continuation lines,
 *  so a long non-ASCII subject never makes an over-long header line. */
function encodeWord(v: string): string {
  if (!NON_ASCII.test(v)) return v
  const words: string[] = []
  let chunk = ''
  for (const ch of v) {
    if (Buffer.byteLength(chunk + ch, 'utf8') > 45) {
      words.push(chunk)
      chunk = ''
    }
    chunk += ch
  }
  if (chunk) words.push(chunk)
  return words.map((w) => `=?UTF-8?B?${Buffer.from(w, 'utf8').toString('base64')}?=`).join('\r\n ')
}

/** One bare address, nothing else: no list, no group, no comment, no route. Anything else is refused, so a
 *  stored address with a comma or a quoted part can never add a second recipient. */
const SINGLE_ADDRESS = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/

/** True when `v` is one plain address the builder will put in a From or To header. */
export function isSingleAddress(v: string): boolean {
  return v.length <= 254 && SINGLE_ADDRESS.test(v)
}

/** A From/To mailbox with an optional display name: quoted when it carries specials, encoded when not ASCII. */
export function formatMailbox(name: string | null | undefined, address: string): string {
  const addr = oneLine(address).trim()
  if (!isSingleAddress(addr)) throw new Error('formatMailbox: not a single address')
  const n = oneLine(name ?? '').replace(/^"+|"+$/g, '').replace(/[<>]/g, '').trim()
  if (!n) return addr
  if (NON_ASCII.test(n)) return `${encodeWord(n)} <${addr}>`
  const bare = /^[A-Za-z0-9!#$%&'*+\-/=?^_`{|}~ ]+$/.test(n)
  return `${bare ? n : `"${n.replace(/(["\\])/g, '\\$1')}"`} <${addr}>`
}

/** Move a Message-ID onto the sending inbox's own domain, so nothing in the headers names the main domain.
 *  `<conv.12.uuid@send.frequencylocal.com>` from `hi@findafreq.com` becomes `<conv.12.uuid@findafreq.com>`. */
export function mailboxMessageId(messageId: string, mailboxAddress: string): string {
  const domain = (mailboxAddress.split('@')[1] ?? '').trim().toLowerCase()
  const m = /^<?([^@<>\s]+)@[^>]*>?$/.exec(messageId.trim())
  if (!m || !domain) return messageId
  return `<${m[1]}@${domain}>`
}

interface RawEmailInput {
  fromName: string | null
  fromAddress: string
  to: string
  subject: string
  /** The plain-text body. Every outreach email carries it. */
  text: string
  /** EMAIL-125: an HTML twin of `text` (the private preview card test). When set the message is
   *  multipart/alternative, plain text first so a client that reads only text still gets every word. */
  html?: string | null
  /** Extra headers: only Message-ID, In-Reply-To, References, List-Unsubscribe and List-Unsubscribe-Post are
   *  kept. Values are made single-line. */
  headers?: Record<string, string>
  /** The Date header's instant. */
  date?: Date
}

/** The only headers a caller may add through `headers` (lowercased). Everything else is dropped: the builder
 *  owns From, To, Subject, Date and the MIME headers, and a Cc, Bcc, Reply-To or Sender must never ride in on a
 *  caller's map (Gmail sends to every Cc and Bcc it finds). */
const ALLOWED_EXTRA = new Set(['message-id', 'in-reply-to', 'references', 'list-unsubscribe', 'list-unsubscribe-post'])

/** A body as base64 in 76-character lines, CRLF line ends first. */
function base64Body(text: string): string {
  return Buffer.from((text ?? '').replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n')
}

/** The RFC 2822 message as text (CRLF line ends): plain text, UTF-8, base64 body; with `html`, a
 *  multipart/alternative of the text and its HTML twin. Pure. */
export function buildRawEmail(input: RawEmailInput): string {
  const lines: string[] = [
    `From: ${formatMailbox(input.fromName, input.fromAddress)}`,
    `To: ${formatMailbox(null, input.to)}`,
    `Subject: ${encodeWord(oneLine(input.subject))}`,
    `Date: ${(input.date ?? new Date()).toUTCString().replace('GMT', '+0000')}`,
  ]
  for (const [k, v] of Object.entries(input.headers ?? {})) {
    const key = k.replace(/[^A-Za-z0-9-]/g, '')
    if (!key || !ALLOWED_EXTRA.has(key.toLowerCase())) continue
    // These are all ASCII by construction (ids and URLs); a non-ASCII character is dropped, never sent raw.
    const value = oneLine(v).replace(/[^\x20-\x7e]/g, '')
    if (value) lines.push(`${key}: ${value}`)
  }
  lines.push('MIME-Version: 1.0')
  if (input.html && input.html.trim()) {
    // A boundary that cannot occur in base64 text (it holds '=' and '_' runs base64 never makes in a line).
    const boundary = `=_fq_${Buffer.from(input.to + (input.subject ?? '')).toString('hex').slice(0, 16)}_alt`
    lines.push(`Content-Type: multipart/alternative; boundary="${boundary}"`)
    const part = (type: string, body: string) =>
      [`--${boundary}`, `Content-Type: ${type}; charset="UTF-8"`, 'Content-Transfer-Encoding: base64', '', base64Body(body)].join('\r\n')
    return `${lines.join('\r\n')}\r\n\r\n${part('text/plain', input.text)}\r\n${part('text/html', input.html)}\r\n--${boundary}--\r\n`
  }
  lines.push('Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64')
  return `${lines.join('\r\n')}\r\n\r\n${base64Body(input.text)}`
}

// ── Reading an inbound Gmail message ───────────────────────────────────────────────────────────────

/** The part of a Gmail `messages.get?format=full` payload this module reads. */
export interface GmailPayloadPart {
  mimeType?: string
  headers?: { name: string; value: string }[]
  body?: { data?: string; size?: number }
  parts?: GmailPayloadPart[]
}

/** One header's value (case-insensitive name), or null. */
export function gmailHeader(part: GmailPayloadPart | undefined, name: string): string | null {
  const want = name.toLowerCase()
  const h = (part?.headers ?? []).find((x) => x.name?.toLowerCase() === want)
  return h?.value?.trim() || null
}

function decodeData(data: string | undefined): string {
  if (!data) return ''
  return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
}

/** The first text/plain body in the message (depth-first), else the first text/html with tags stripped. */
export function gmailPlainText(payload: GmailPayloadPart | undefined): string {
  const walk = (p: GmailPayloadPart | undefined, type: string): string | null => {
    if (!p) return null
    if ((p.mimeType ?? '').toLowerCase() === type && p.body?.data) return decodeData(p.body.data)
    for (const c of p.parts ?? []) {
      const hit = walk(c, type)
      if (hit) return hit
    }
    return null
  }
  const plain = walk(payload, 'text/plain')
  if (plain) return plain.trim()
  const html = walk(payload, 'text/html')
  return html ? html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : ''
}

/** The address inside a From header, lowercased. */
export function headerAddress(v: string | null): string {
  const s = (v ?? '').trim()
  const lt = s.lastIndexOf('<')
  const inner = lt >= 0 ? s.slice(lt + 1, s.indexOf('>', lt) > lt ? s.indexOf('>', lt) : undefined) : s
  return inner.replace(/[<>\s"]/g, '').toLowerCase()
}

/** True when the message is a delivery failure notice (a bounce) rather than a person writing back. */
export function isBounceMessage(payload: GmailPayloadPart | undefined): boolean {
  const local = headerAddress(gmailHeader(payload, 'From')).split('@')[0] ?? ''
  if (local === 'mailer-daemon' || local === 'postmaster') return true
  if (gmailHeader(payload, 'X-Failed-Recipients')) return true
  return /multipart\/report/i.test(gmailHeader(payload, 'Content-Type') ?? '') && /delivery-status/i.test(gmailHeader(payload, 'Content-Type') ?? '')
}

/** True when a bounce is permanent (the address does not exist or refuses mail for good): a 5.x.x status
 *  or Gmail's own "Address not found" wording. A 4.x.x (try again later) is not, and suppresses nothing. */
export function isPermanentBounce(text: string): boolean {
  const t = text ?? ''
  if (/\b4\.\d{1,3}\.\d{1,3}\b/.test(t) && !/\b5\.\d{1,3}\.\d{1,3}\b/.test(t)) return false
  return /\b5\.\d{1,3}\.\d{1,3}\b/.test(t) || /\b55\d\b/.test(t) || /address not found|does not exist|user unknown|no such user/i.test(t)
}

/** The Message-IDs a reply points at (In-Reply-To first, then References, newest last), deduped. */
export function replyTargets(payload: GmailPayloadPart | undefined): string[] {
  const ids = `${gmailHeader(payload, 'In-Reply-To') ?? ''} ${gmailHeader(payload, 'References') ?? ''}`.match(/<[^<>\s]+>/g) ?? []
  return [...new Set(ids)]
}
