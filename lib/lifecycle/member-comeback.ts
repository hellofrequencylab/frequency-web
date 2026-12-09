// THE MEMBER COME-BACK NOTES (LIVE-3271, beta usability plan step 2), the pure half. A new member who has not said
// Going to anything hears from Daniel twice in their first week: on day 1 with what is on near them, and on day 3
// with one gathering worth showing up for. Before this, nothing reached a new member between the welcome email and
// the Thursday "This week" list: 0 come-back notes to 28 new members in the 45 days to 2026-12-08, and 13 of the
// 17 from the last 30 days never came back after day one.
//
// THE RULE (the come-back rule Daniel set for every flow: "1h, 1d, 3d max", here day 1 and day 3 only):
//   - day 1 is due from 20 hours after joining until 72 hours; day 3 from 72 hours until 7 days.
//   - one note per run, and a missed day 1 is never sent late: once day 3 is due, only day 3 goes.
//   - the first Going ends it for good, and so does an empty week (nothing on near them = nothing to say).
//   - only 8 AM to 8 PM Pacific, the launch region's clock.
// The IO half (who is due, the send) is lib/lifecycle/member-comeback-io.ts. Voice: docs/CONTENT-VOICE.md and
// Daniel's outreach answers ("Hey", sign "Daniel Tyack / Founder", short, no em dashes).

import { palette } from '@/lib/theme/palette'
import { emailType } from '@/lib/theme/email-type'
import { emailButton, emailRow } from '@/lib/email'
import { HOME_TZ, hourInZone } from '@/lib/time/zone'
import type { ThisWeekEvent } from '@/lib/this-week'

const MEMBER_COMEBACK_KIND = 'member_comeback'

export type MemberComebackStep = 'd1' | 'd3'

const HOUR_MS = 3_600_000
const D1_FROM = 20 * HOUR_MS
const D3_FROM = 72 * HOUR_MS
const END = 7 * 24 * HOUR_MS

/** Local hours a note may go out: 8:00 up to, not including, 20:00 Pacific. */
const OPEN_HOUR = 8
const CLOSE_HOUR = 20

/** The claim key, one per member and step: cron_run_markers and the outbox both key on it. */
export function memberComebackKey(profileId: string, step: MemberComebackStep): string {
  return `${MEMBER_COMEBACK_KIND}:${profileId}:${step}`
}

/** Which note, if any, is due for this member right now. `sent` holds the steps already claimed. */
export function memberComebackDue(input: {
  joinedAt: string
  now: Date
  sent: ReadonlySet<MemberComebackStep>
  hasGoing: boolean
}): MemberComebackStep | null {
  if (input.hasGoing) return null
  const joined = Date.parse(input.joinedAt)
  if (!Number.isFinite(joined)) return null
  const age = input.now.getTime() - joined
  if (age < D1_FROM || age >= END) return null
  const hour = hourInZone(input.now, HOME_TZ)
  if (hour < OPEN_HOUR || hour >= CLOSE_HOUR) return null
  if (age >= D3_FROM) return input.sent.has('d3') ? null : 'd3'
  return input.sent.has('d1') || input.sent.has('d3') ? null : 'd1'
}

/** The first word of a name, or null for nothing name-like (empty, an email address). */
function firstWord(name: string | null | undefined): string | null {
  const n = (name ?? '').trim()
  if (!n || n.includes('@')) return null
  return n.split(/\s+/)[0]?.slice(0, 40) || null
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function whenLine(startsAt: string): string {
  // starts_at holds the Pacific wall clock as UTC parts, so read the parts in UTC.
  const d = new Date(startsAt)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })
}

interface RenderInput {
  step: MemberComebackStep
  displayName: string | null
  events: readonly ThisWeekEvent[]
  baseUrl: string
  unsubscribeUrl: string
}

interface Rendered {
  subject: string
  preheader: string
  bodyHtml: string
  text: string
}

/** Pure: subject, card body and text twin for one note. Every host-typed string is escaped. */
export function renderMemberComeback(input: RenderInput): Rendered {
  const { step, events, baseUrl, unsubscribeUrl } = input
  const first = firstWord(input.displayName)
  const hey = first ? `Hey ${first},` : 'Hey,'
  const shown = events.slice(0, step === 'd1' ? 3 : 2)
  const subject = step === 'd1' ? 'What’s happening near you this week' : 'One thing worth showing up for'
  const lead =
    step === 'd1'
      ? 'Glad you’re here. The easiest way in is one small thing: pick something on this week, tap Going, and we’ll remind you the day before.'
      : 'Still finding your way around? Here’s what’s coming up near you. Showing up once is the whole trick.'
  const cta = step === 'd1' ? { label: 'See what’s happening this week', href: `${baseUrl}/events` } : { label: 'Pick one thing', href: `${baseUrl}/feed` }
  const preheader = step === 'd1' ? 'A few gatherings near you this week.' : 'One small gathering near you.'

  const rows = shown.map((e) => emailRow(escapeHtml(e.title), `${escapeHtml(whenLine(e.startsAt))}${e.where ? ` · ${escapeHtml(e.where)}` : ''}`, e.url)).join('')
  const p = (t: string) => `<p data-fq="fq-p" style="font-size:15px;color:${palette.textMuted};line-height:1.65;margin:0 0 16px;">${t}</p>`
  const bodyHtml = `
    <h1 data-fq="fq-h1" style="font-family:${emailType.display};font-size:28px;font-weight:${emailType.displayWeight};letter-spacing:${emailType.displayTracking};color:${palette.emailHeading};margin:0 0 16px;line-height:1.1;">${escapeHtml(hey)}</h1>
    ${p(escapeHtml(lead))}
    ${rows}
    ${emailButton(cta.label, cta.href)}
    ${p('Daniel Tyack<br>Founder')}
    <hr style="border:none;border-top:1px solid ${palette.emailBorder};margin:26px 0;">
    <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
      You get this because you joined Frequency this week. Two notes at most, and none once you say Going.
      <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Unsubscribe</a>.
    </p>
  `
  const lines = [hey, '', lead, '']
  for (const e of shown) {
    lines.push(`  · ${e.title}, ${whenLine(e.startsAt)}${e.where ? ` · ${e.where}` : ''}`)
    lines.push(`    ${e.url}`)
  }
  lines.push('', `${cta.label}: ${cta.href}`, '', 'Daniel Tyack', 'Founder', '', `Unsubscribe: ${unsubscribeUrl}`)
  return { subject, preheader, bodyHtml, text: lines.join('\n') + '\n' }
}
