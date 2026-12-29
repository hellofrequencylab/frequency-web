// THE ONE EMAILS LIST, PURE HALF (EMAIL-151, plan 3.3, screens D2 / P2). Campaigns and sequence emails in one
// list with one set of filters (All, Drafts, Scheduled, Sent, In a sequence) and a search over the subject.
// No I/O, so the rules are tested on their own.

import { emailResultHref, emailSequenceHref, emailWriteHref } from './email-app-core'

export type EmailListTab = 'all' | 'drafts' | 'scheduled' | 'sent' | 'sequence'

export const EMAIL_LIST_TABS: readonly { value: EmailListTab; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'drafts', label: 'Drafts' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'sent', label: 'Sent' },
  { value: 'sequence', label: 'In a sequence' },
]

export type EmailRowStatus = 'draft' | 'failed' | 'scheduled' | 'sending' | 'sent' | 'on' | 'off'

export interface EmailListRow {
  key: string
  subject: string
  /** The second line: who it went to, or which sequence it belongs to. */
  detail: string
  status: EmailRowStatus
  /** ISO time for the When column; null for a sequence email (it is ongoing). */
  at: string | null
  clicked: number | null
  replied: number | null
  href: string
  /** The campaign behind the row, for the row menu; null for a sequence email. */
  campaignId: string | null
  /** LIVE-4975: a sequence email that has gone out: how many people got it and when it last went. */
  sends?: StepSends | null
}

/** LIVE-4975: one email written to one person (a contact's Message box or a reply in a thread). */
export interface ListDirectSend {
  id: string
  conversationId: string
  subject: string
  to: string | null
  at: string
}

/** LIVE-4975: how many people one sequence email went to, and when it last went. */
export interface StepSends {
  sent: number
  lastSentAt: string | null
}

export interface ListCampaign {
  id: string
  subject: string
  status: 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed'
  recipientCount: number
  scheduledFor: string | null
  sentAt: string | null
  createdAt: string | null
}

export interface ListSequence {
  id: string
  name: string
  enabled: boolean
  steps: { id: string; order: number; subject: string; enabled: boolean }[]
}

const people = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'person' : 'people'}`

/** A campaign sent to one person also opens a thread with its subject: that thread's first email is the campaign,
 *  not a second send. Within an hour of the campaign going out counts as the same email. */
const RELAY_WINDOW_MS = 60 * 60 * 1000
function isCampaignRelay(d: ListDirectSend, sent: readonly ListCampaign[]): boolean {
  const t = Date.parse(d.at)
  return sent.some((c) => c.subject.trim() === d.subject.trim() && !!c.sentAt && Math.abs(Date.parse(c.sentAt) - t) <= RELAY_WINDOW_MS)
}

/** The time a row sorts by: when it went, when it goes, or when it was last edited. */
const sortTime = (r: EmailListRow) => (r.at ? Date.parse(r.at) || 0 : 0)

/** Build the rows: campaigns and one-to-one emails newest first, then each sequence's emails in step order. Pure.
 *  LIVE-4975: one-to-one emails and the sequence emails that went out count as sent, so Sent shows every email. */
export function buildEmailRows(
  slug: string,
  campaigns: readonly ListCampaign[],
  sequences: readonly ListSequence[],
  clicks: ReadonlyMap<string, number>,
  replies: ReadonlyMap<string, number> | null,
  direct: readonly ListDirectSend[] = [],
  stepSends: ReadonlyMap<string, StepSends> = new Map(),
): EmailListRow[] {
  const rows: EmailListRow[] = campaigns.map((c) => {
    const at = c.status === 'sent' ? c.sentAt : c.status === 'scheduled' ? c.scheduledFor : c.createdAt
    const editable = c.status === 'draft' || c.status === 'failed'
    return {
      key: `c-${c.id}`,
      subject: c.subject || 'Untitled email',
      detail: c.status === 'sent' ? `To ${people(c.recipientCount)}` : c.status === 'failed' ? 'Did not send' : 'Not sent yet',
      status: c.status,
      at: at ?? null,
      clicked: c.status === 'sent' ? clicks.get(c.id) ?? 0 : null,
      replied: c.status === 'sent' && replies ? replies.get(c.id) ?? 0 : null,
      // LIVE-4958: rows open the Email app itself (writer or results), not an old address that redirects.
      href: editable ? emailWriteHref(slug, { edit: c.id }) : emailResultHref(slug, c.id),
      campaignId: c.id,
    }
  })
  const sentCampaigns = campaigns.filter((c) => c.status === 'sent')
  for (const d of direct) {
    if (isCampaignRelay(d, sentCampaigns)) continue
    rows.push({
      key: `m-${d.id}`,
      subject: d.subject || 'Untitled email',
      detail: d.to ? `To ${d.to}` : 'To 1 person',
      status: 'sent',
      at: d.at,
      clicked: null,
      replied: null,
      href: `/spaces/${slug}/email/messages/${encodeURIComponent(d.conversationId)}`,
      campaignId: null,
    })
  }
  rows.sort((a, b) => sortTime(b) - sortTime(a))
  for (const seq of sequences) {
    const steps = [...seq.steps].sort((a, b) => a.order - b.order)
    steps.forEach((step, i) => {
      const sends = stepSends.get(step.id) ?? null
      rows.push({
        key: `s-${step.id}`,
        subject: step.subject || 'Untitled email',
        detail: `Email ${i + 1} of ${seq.name || 'a sequence'}${sends?.sent ? `, sent to ${people(sends.sent)}` : ''}`,
        status: seq.enabled && step.enabled ? 'on' : 'off',
        at: null,
        clicked: null,
        replied: null,
        href: emailSequenceHref(slug, seq.id),
        campaignId: null,
        sends,
      })
    })
  }
  return rows
}

const TAB_STATUSES: Record<Exclude<EmailListTab, 'all'>, readonly EmailRowStatus[]> = {
  drafts: ['draft', 'failed'],
  scheduled: ['scheduled', 'sending'],
  sent: ['sent'],
  sequence: ['on', 'off'],
}

/** The rows a tab and a search show. Search matches the subject or the second line, any case. Pure. */
export function filterEmailRows(rows: readonly EmailListRow[], tab: EmailListTab, query: string): EmailListRow[] {
  const q = query.trim().toLowerCase()
  const shown = rows.filter((r) => {
    // LIVE-4975: a sequence email that has gone out to anyone is in Sent too.
    const sentSequence = tab === 'sent' && !!r.sends?.sent
    if (tab !== 'all' && !TAB_STATUSES[tab].includes(r.status) && !sentSequence) return false
    return !q || r.subject.toLowerCase().includes(q) || r.detail.toLowerCase().includes(q)
  })
  if (tab !== 'sent') return shown
  // LIVE-4975: Sent reads newest first, a sequence email by the last time it went.
  const lastSent = (r: EmailListRow) => Date.parse(r.sends?.lastSentAt ?? r.at ?? '') || 0
  return [...shown].sort((a, b) => lastSent(b) - lastSent(a))
}

export const EMAIL_ROW_LABEL: Record<EmailRowStatus, string> = {
  draft: 'Draft',
  failed: 'Did not send',
  scheduled: 'Scheduled',
  sending: 'Sending',
  sent: 'Sent',
  on: 'On',
  off: 'Off',
}

// THE ROW MENU (EMAIL-157, screens D2g / P2g). Always visible, one per campaign row. Each choice maps to a
// path that already has its own guard: See results (sent), Duplicate (any campaign, makes a new draft),
// Move to drafts (scheduled, the cancel-send path), Delete (draft or did-not-send only). A sequence email
// keeps its home on the Sequences page, so it has no menu here. "Resend to people who did not click" waits
// for an audience rule that can name them.
export type EmailRowAction = 'results' | 'duplicate' | 'drafts' | 'delete'

export const EMAIL_ROW_ACTION_LABEL: Record<EmailRowAction, string> = {
  results: 'See results',
  duplicate: 'Duplicate',
  drafts: 'Move to drafts',
  delete: 'Delete',
}

/** The menu a row offers, in the screen's order. Pure. */
export function emailRowActions(row: Pick<EmailListRow, 'status' | 'campaignId'>): EmailRowAction[] {
  if (!row.campaignId) return []
  switch (row.status) {
    case 'sent':
      return ['results', 'duplicate']
    case 'scheduled':
      return ['duplicate', 'drafts']
    case 'draft':
    case 'failed':
      return ['duplicate', 'delete']
    default:
      return ['duplicate']
  }
}
