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

/** Build the rows: campaigns newest first, then each sequence's emails in step order. Pure. */
export function buildEmailRows(
  slug: string,
  campaigns: readonly ListCampaign[],
  sequences: readonly ListSequence[],
  clicks: ReadonlyMap<string, number>,
  replies: ReadonlyMap<string, number> | null,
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
  for (const seq of sequences) {
    const steps = [...seq.steps].sort((a, b) => a.order - b.order)
    steps.forEach((step, i) => {
      rows.push({
        key: `s-${step.id}`,
        subject: step.subject || 'Untitled email',
        detail: `Email ${i + 1} of ${seq.name || 'a sequence'}`,
        status: seq.enabled && step.enabled ? 'on' : 'off',
        at: null,
        clicked: null,
        replied: null,
        href: emailSequenceHref(slug, seq.id),
        campaignId: null,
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
  return rows.filter((r) => {
    if (tab !== 'all' && !TAB_STATUSES[tab].includes(r.status)) return false
    return !q || r.subject.toLowerCase().includes(q) || r.detail.toLowerCase().includes(q)
  })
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
