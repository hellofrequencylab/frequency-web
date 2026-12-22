// THE MORNING DIGEST, the pure half (Phase 4 of the unified Projects, Calendar and Team plan; owner ruling
// 2026-12-01: tags and hand-overs arrive at once, everything else rolls into one morning digest). One email
// and one push a day per teammate: their own Today (lib/work/needs-you-core.ts, Mine), plus how many quiet
// project notes came in since yesterday. It reads the same model Today draws, never a second list, so the
// email and the page always agree. lib/work/today-digest.ts does the reads and the sends.
//
// PURE: no IO, no clock. Copy follows docs/CONTENT-VOICE.md: plain, warm, no dashes.

import { emailButton, emailKicker } from '@/lib/email'
import { palette } from '@/lib/theme/palette'
import type { NeedsYouModel } from './needs-you-core'

/** The sections the digest carries, in Today's order. Later stays on the page: the digest is today. */
const DIGEST_SECTIONS = ['now', 'decide'] as const

/** Rows shown per section before "and N more". */
const ROWS_PER_SECTION = 5

export interface TodayDigest {
  subject: string
  /** The push line, and the email's opening line. */
  lead: string
  html: string
  text: string
  /** Rows the digest names, across its sections. */
  count: number
}

interface DigestRowView {
  title: string
  sub: string
  href: string
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** True when Today itself has a row for the reader (so the subject speaks about Today, not a request). */
function hasTodayRows(model: NeedsYouModel): boolean {
  return DIGEST_SECTIONS.some((k) => (model.sections.find((s) => s.key === k)?.rows.length ?? 0) > 0)
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/** One row as the digest words it: the title and the plain line under it. PURE. */
function rowView(row: NeedsYouModel['sections'][number]['rows'][number]): DigestRowView {
  if (row.kind === 'todo') {
    const bits = [row.parent?.title, row.dueLabel ? (row.overdue ? `was due ${row.dueLabel}` : `due ${row.dueLabel}`) : null, row.assignee && !row.mine ? `with ${row.assignee.name}` : null]
    if (!row.assignee) bits.push('nobody has this yet')
    return { title: row.title, sub: bits.filter(Boolean).join(' · '), href: row.href }
  }
  return { title: row.title, sub: row.sub, href: row.href }
}

/** LIVE-3994: a Feature request the reader filed that was answered since the last digest. */
export interface AnsweredRequest {
  planId: string
  title: string
  answer: 'accepted' | 'deferred' | 'declined'
  /** Who owns it now, for an accepted request. */
  ownerName: string | null
  href: string
}

/** LIVE-3994: one raw space_plans row of a Feature request, as the digest reads it. */
export interface RequestRow {
  id: string
  title: string
  createdBy: string | null
  ownerProfileId: string | null
  acceptedAt: string | null
  archivedAt: string | null
  status: string | null
}

/** LIVE-3994: what happened to a request since `sinceMs`, or null when nothing did. Won't do archives a
 *  request that was never accepted; Not now stamps accepted_at and sets Deferred; Accept stamps accepted_at
 *  and leaves it live. An Undo of Won't do clears archived_at, so it reads as nothing again. PURE. */
export function requestAnswer(row: RequestRow, sinceMs: number): AnsweredRequest['answer'] | null {
  const at = (v: string | null) => (v ? Date.parse(v) : NaN)
  if (!row.acceptedAt && at(row.archivedAt) >= sinceMs) return 'declined'
  if (at(row.acceptedAt) >= sinceMs && !row.archivedAt) return row.status === 'deferred' ? 'deferred' : 'accepted'
  return null
}

/** LIVE-3994: the plain line under an answered request. PURE. */
export function answeredRequestLine(r: AnsweredRequest): string {
  if (r.answer === 'accepted') return r.ownerName ? `Accepted. ${r.ownerName} owns it.` : 'Accepted.'
  if (r.answer === 'deferred') return 'Not now. It is put away as Deferred.'
  return "Won't do. It was archived."
}

/** The plain lead line: "2 overdue, 1 due today and 1 tag." Empty when nothing waits. PURE. */
export function digestLead(counts: NeedsYouModel['counts'], quietNotes: number, answeredRequests = 0): string {
  const parts: string[] = []
  if (counts.overdue) parts.push(`${counts.overdue} overdue`)
  if (counts.today) parts.push(`${counts.today} due today`)
  if (counts.tagged) parts.push(plural(counts.tagged, 'tag', 'tags'))
  if (counts.decide) parts.push(`${counts.decide} to decide`)
  if (quietNotes) parts.push(plural(quietNotes, 'new project note', 'new project notes'))
  if (answeredRequests) parts.push(plural(answeredRequests, 'answer to your request', 'answers to your requests'))
  if (!parts.length) return ''
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
  return `Morning. You have ${list}.`
}

/**
 * Compose one person's digest from their Today. Null when nothing in it needs them today and no quiet
 * note came in (a hollow digest is never sent). `todayUrl` is absolute; row links are made absolute
 * against `baseUrl`. PURE.
 */
export function buildTodayDigest(
  model: NeedsYouModel,
  opts: { quietNotes: number; baseUrl: string; todayUrl: string; answeredRequests?: readonly AnsweredRequest[] },
): TodayDigest | null {
  const answeredRequests = opts.answeredRequests ?? []
  const lead = digestLead(model.counts, opts.quietNotes, answeredRequests.length)
  if (!lead) return null
  const abs = (href: string) => (/^https?:\/\//.test(href) ? href : `${opts.baseUrl}${href}`)

  const htmlParts: string[] = [emailKicker('Today'), `<p data-fq="fq-p" style="font-size:16px;color:${palette.text};line-height:1.6;margin:0 0 20px;">${escapeHtml(lead)}</p>`]
  const textParts: string[] = [lead, '']
  let count = 0

  for (const key of DIGEST_SECTIONS) {
    const section = model.sections.find((s) => s.key === key)
    if (!section || section.rows.length === 0) continue
    const shown = section.rows.slice(0, ROWS_PER_SECTION).map(rowView)
    const more = section.rows.length - shown.length
    count += section.rows.length
    htmlParts.push(
      `<p data-fq="fq-muted" style="margin:20px 0 8px;font-size:11px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:${palette.textMuted};">${escapeHtml(section.title)}</p>`,
      ...shown.map(
        (r) => `
    <div style="border-left:3px solid ${palette.emailBorderStrong};padding:2px 0 2px 14px;margin:0 0 12px;">
      <p data-fq="fq-p" style="margin:0 0 2px;font-size:15px;font-weight:700;"><a href="${escapeHtml(abs(r.href))}" style="color:${palette.text};text-decoration:none;">${escapeHtml(r.title)}</a></p>
      ${r.sub ? `<p data-fq="fq-muted" style="margin:0;font-size:14px;color:${palette.textMuted};line-height:1.5;">${escapeHtml(r.sub)}</p>` : ''}
    </div>`,
      ),
      more > 0 ? `<p data-fq="fq-muted" style="margin:0 0 12px;font-size:13px;color:${palette.textMuted};">And ${more} more on Today.</p>` : '',
    )
    textParts.push(section.title.toUpperCase(), ...shown.map((r) => `- ${r.title}${r.sub ? ` (${r.sub})` : ''}`))
    if (more > 0) textParts.push(`And ${more} more on Today.`)
    textParts.push('')
  }

  // LIVE-3994: the asker hears the answer to each Feature request they filed, once, the morning after.
  if (answeredRequests.length) {
    const title = 'Your requests'
    const shown = answeredRequests.slice(0, ROWS_PER_SECTION).map((r) => ({ title: r.title, sub: answeredRequestLine(r), href: r.href }))
    const more = answeredRequests.length - shown.length
    count += answeredRequests.length
    htmlParts.push(
      `<p data-fq="fq-muted" style="margin:20px 0 8px;font-size:11px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:${palette.textMuted};">${title}</p>`,
      ...shown.map(
        (r) => `
    <div style="border-left:3px solid ${palette.emailBorderStrong};padding:2px 0 2px 14px;margin:0 0 12px;">
      <p data-fq="fq-p" style="margin:0 0 2px;font-size:15px;font-weight:700;"><a href="${escapeHtml(abs(r.href))}" style="color:${palette.text};text-decoration:none;">${escapeHtml(r.title)}</a></p>
      <p data-fq="fq-muted" style="margin:0;font-size:14px;color:${palette.textMuted};line-height:1.5;">${escapeHtml(r.sub)}</p>
    </div>`,
      ),
      more > 0 ? `<p data-fq="fq-muted" style="margin:0 0 12px;font-size:13px;color:${palette.textMuted};">And ${more} more on Projects.</p>` : '',
    )
    textParts.push(title.toUpperCase(), ...shown.map((r) => `- ${r.title} (${r.sub})`))
    if (more > 0) textParts.push(`And ${more} more on Projects.`)
    textParts.push('')
  }

  if (opts.quietNotes) {
    const line = `${plural(opts.quietNotes, 'note', 'notes')} came in on your projects since yesterday. They are in your Inbox.`
    htmlParts.push(`<p data-fq="fq-muted" style="margin:16px 0 0;font-size:14px;color:${palette.textMuted};">${escapeHtml(line)}</p>`)
    textParts.push(line, '')
  }

  htmlParts.push(emailButton('Open Today', opts.todayUrl))
  textParts.push(`Open Today: ${opts.todayUrl}`)

  const head = [model.counts.overdue ? `${model.counts.overdue} overdue` : null, model.counts.today ? `${model.counts.today} due today` : null, model.counts.tagged ? plural(model.counts.tagged, 'tag', 'tags') : null].filter(Boolean)
  const subject = head.length ? `Today: ${head.join(', ')}` : answeredRequests.length && !hasTodayRows(model) ? 'Today: an answer to your request' : 'Today: what needs you'
  return { subject, lead, html: htmlParts.filter(Boolean).join('\n'), text: `${textParts.join('\n')}\n`, count }
}

/**
 * Who this run sends to. The cap counts only people with a digest to send who have not had today's yet,
 * so quiet teammates and finished sends never use up a place and push a real digest out of the run.
 * `deferred` is how many real digests did not fit; the cron logs it, so a cut-off is never silent.
 */
export function pickDigestRecipients(
  candidates: readonly { profileId: string; hasDigest: boolean; alreadySent: boolean }[],
  limit: number,
): { send: string[]; quiet: number; deferred: number } {
  const due = candidates.filter((c) => c.hasDigest && !c.alreadySent).map((c) => c.profileId)
  const cap = Math.max(1, Math.floor(limit))
  return { send: due.slice(0, cap), quiet: candidates.length - due.length, deferred: Math.max(0, due.length - cap) }
}
