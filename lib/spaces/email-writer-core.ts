// THE PHONE EMAIL WRITER, THE PURE HALF (EMAIL-163, plan 4.1 + 4.4, screens P3 / P3e / P3f / P6 / P6a-g / C07).
// The checks that run while the owner writes, the summary line, the send times on offer and the words on the
// last button. No IO, so it is unit-tested. The server still re-checks everything on send (consent, caps,
// email check, footer, unsubscribe); these checks only say early what would stop or weaken a send.

import { unfilledBlank } from './email-starter-templates'

export type CheckState = 'pass' | 'look' | 'fix'
export interface WriterCheck {
  key: string
  /** What passed, or what to do. */
  label: string
  state: CheckState
}

export interface WriterDraft {
  subject: string
  body: string
  /** People the audience reaches after the consent filter, or null while counting. */
  count: number | null
  /** Email is on for the Space. */
  canSend: boolean
}

/** A phone shows about this much of a subject before it cuts it off. */
export const PHONE_SUBJECT_MAX = 50
/** The undo window before a send is handed off (plan 4.4). */
export const UNDO_SECONDS = 10

const URL_RE = /https?:\/\/[^\s<>()"']+/g

function brokenLink(body: string): string | null {
  for (const raw of body.match(URL_RE) ?? []) {
    const link = raw.replace(/[.,;:!?]+$/, '')
    try {
      const u = new URL(link)
      if (!u.hostname.includes('.') || u.hostname.endsWith('.')) return link
    } catch {
      return link
    }
  }
  return null
}

/** The eight checks, in the order the sheet lists them. Pure. */
export function writerChecks(d: WriterDraft): WriterCheck[] {
  const subject = d.subject.trim()
  const body = d.body.trim()
  const blank = unfilledBlank(d.subject, d.body)
  const link = brokenLink(d.body)
  return [
    subject ? { key: 'subject', label: 'Subject is set', state: 'pass' } : { key: 'subject', label: 'Add a subject', state: 'fix' },
    !subject || subject.length <= PHONE_SUBJECT_MAX
      ? { key: 'subject-fit', label: 'Subject fits a phone', state: 'pass' }
      : { key: 'subject-fit', label: `Subject is ${subject.length} letters. A phone shows about ${PHONE_SUBJECT_MAX}`, state: 'look' },
    body ? { key: 'body', label: 'The email has words', state: 'pass' } : { key: 'body', label: 'Write the email', state: 'fix' },
    blank ? { key: 'blank', label: `Fill in ${blank}`, state: 'fix' } : { key: 'blank', label: 'No blanks left to fill in', state: 'pass' },
    link ? { key: 'links', label: `This link looks unfinished: ${link}`, state: 'fix' } : { key: 'links', label: 'Every link is complete', state: 'pass' },
    d.count === null
      ? { key: 'people', label: 'Counting who gets it', state: 'look' }
      : d.count > 0
        ? { key: 'people', label: `${d.count.toLocaleString()} ${d.count === 1 ? 'person gets' : 'people get'} it`, state: 'pass' }
        : { key: 'people', label: 'Nobody in this audience can get email yet', state: 'fix' },
    d.canSend ? { key: 'email-on', label: 'Email is on for your Space', state: 'pass' } : { key: 'email-on', label: 'Turn email on for your Space', state: 'fix' },
    { key: 'footer', label: 'Footer and unsubscribe are added', state: 'pass' },
  ]
}

/** The checks the email DESIGNER shows under its envelope (EMAIL-173): the same words as the writer, for the parts a
 *  designer door owns (subject, preview line, footer). Blocks carry the words, so the body checks stay with the
 *  designer's own canvas. Pure. */
export function designerChecks(d: { subject: string; preheader: string }): WriterCheck[] {
  const subject = d.subject.trim()
  const blank = unfilledBlank(d.subject, '')
  return [
    subject ? { key: 'subject', label: 'Subject is set', state: 'pass' } : { key: 'subject', label: 'Add a subject', state: 'fix' },
    !subject || subject.length <= PHONE_SUBJECT_MAX
      ? { key: 'subject-fit', label: 'Subject fits a phone', state: 'pass' }
      : { key: 'subject-fit', label: `Subject is ${subject.length} letters. A phone shows about ${PHONE_SUBJECT_MAX}`, state: 'look' },
    blank ? { key: 'blank', label: `Fill in ${blank}`, state: 'fix' } : { key: 'blank', label: 'No blanks left to fill in', state: 'pass' },
    d.preheader.trim()
      ? { key: 'preview', label: 'Preview line is set', state: 'pass' }
      : { key: 'preview', label: 'Add a preview line so people see more than the subject', state: 'look' },
    { key: 'footer', label: 'Footer and unsubscribe are added', state: 'pass' },
  ]
}

/** The line at the top of Checks and on Review. Pure. */
export function checksSummary(checks: readonly WriterCheck[]): { state: CheckState; line: string } {
  const fix = checks.filter((c) => c.state === 'fix').length
  const look = checks.filter((c) => c.state === 'look').length
  const passed = checks.length - fix - look
  if (fix > 0) return { state: 'fix', line: `${fix} ${fix === 1 ? 'thing' : 'things'} to fix before this can go out.` }
  if (look > 0) return { state: 'look', line: `${passed} of ${checks.length} passed. You can send, and ${look === 1 ? 'one thing' : `${look} things`} would help.` }
  return { state: 'pass', line: `All ${checks.length} passed. This is ready to send.` }
}

/** 8:00 AM tomorrow on this device's clock, as an instant. Pure. */
export function tomorrowAtEight(nowMs: number): Date {
  const d = new Date(nowMs)
  d.setDate(d.getDate() + 1)
  d.setHours(8, 0, 0, 0)
  return d
}

/** "Tue, Jan 5, 9:30 AM" in this device's zone. Pure for a given zone. */
export function whenLabel(at: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone }).format(at)
}

/** The last button says what will happen and to how many people (C07). Pure. */
export function finalButtonLabel(input: { when: Date | null; count: number | null; timeZone?: string }): string {
  const people = input.count === null ? '' : `, to ${input.count.toLocaleString()} ${input.count === 1 ? 'person' : 'people'}`
  return input.when ? `Schedule for ${whenLabel(input.when, input.timeZone)}${people}` : `Send now${people}`
}

/** Who a send leaves out, by reason, as the audience preview counted them (D5 "Left out"). */
export interface LeftOutCounts {
  invalid: number
  duplicate: number
  unknownConsent: number
  unsubscribed: number
  suppressed: number
  muted: number
}

const LEFT_OUT_WORDS: [keyof LeftOutCounts, string][] = [
  ['unsubscribed', 'unsubscribed'],
  ['suppressed', 'bounced or marked spam'],
  ['unknownConsent', 'never said yes'],
  ['muted', 'turned this kind of email off'],
  ['invalid', 'with an address that cannot get mail'],
  ['duplicate', 'listed twice'],
]

/** "Left out: 3 unsubscribed, 1 bounced or marked spam." from the preview's counts, or null before it counts. Pure. */
export function leftOutLine(excluded: LeftOutCounts | null | undefined): string | null {
  if (!excluded) return null
  const parts = LEFT_OUT_WORDS.filter(([k]) => excluded[k] > 0).map(([k, w]) => `${excluded[k].toLocaleString()} ${w}`)
  return parts.length ? `Left out: ${parts.join(', ')}.` : 'Nobody in this audience is left out.'
}
