// THE ONE EMAILS LIST, PURE HALF (EMAIL-151, plan 3.3, screens D2 / P2). Campaigns and sequence emails in one
// list with one set of filters (All, Drafts, Scheduled, Sent, In a sequence) and a search over the subject.
// No I/O, so the rules are tested on their own.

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
  const base = `/spaces/${slug}/settings/email`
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
      href: editable ? `${base}?edit=${encodeURIComponent(c.id)}` : `${base}?view=all#campaign-${c.id}`,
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
        href: `/spaces/${slug}/settings/automation`,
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
