// THE PLATFORM LEDGER, FOLDED FOR A SPACE (EMAIL-178). A campaign the house Space sends through the platform path
// writes its delivery and engagement to `email_events` (keyed on campaign_id and address), and its outreach_sends rows
// stay `queued` with no provider id. Read only the Space ledger and the Results, Emails list and delivery numbers
// all say 0 for mail that went out. This folds the platform rows into the same counts, each person once. Pure.

export interface PlatformEventRow {
  campaign_id: string | null
  email: string | null
  event_type: string | null
}

export interface PlatformFold {
  /** Distinct people who clicked, per campaign. */
  clicksByCampaign: Map<string, number>
  sent: number
  delivered: number
  bounced: number
  complained: number
  opened: number
  clicked: number
}

const KINDS = ['sent', 'delivered', 'bounced', 'complained', 'opened', 'clicked'] as const
type Kind = (typeof KINDS)[number]
const ALIAS: Record<string, Kind> = { complaint: 'complained', open: 'opened', click: 'clicked', bounce: 'bounced' }

export function foldPlatformEvents(rows: readonly PlatformEventRow[]): PlatformFold {
  const seen: Record<Kind, Set<string>> = {
    sent: new Set(),
    delivered: new Set(),
    bounced: new Set(),
    complained: new Set(),
    opened: new Set(),
    clicked: new Set(),
  }
  const clickers = new Map<string, Set<string>>()
  for (const r of rows) {
    const email = (r.email ?? '').trim().toLowerCase()
    const raw = (r.event_type ?? '').trim().toLowerCase()
    const kind = (KINDS as readonly string[]).includes(raw) ? (raw as Kind) : ALIAS[raw]
    if (!email || !r.campaign_id || !kind) continue
    seen[kind].add(`${r.campaign_id}:${email}`)
    if (kind === 'clicked') {
      const set = clickers.get(r.campaign_id) ?? new Set<string>()
      set.add(email)
      clickers.set(r.campaign_id, set)
    }
  }
  return {
    clicksByCampaign: new Map([...clickers].map(([id, set]) => [id, set.size])),
    sent: seen.sent.size,
    delivered: seen.delivered.size,
    bounced: seen.bounced.size,
    complained: seen.complained.size,
    opened: seen.opened.size,
    clicked: seen.clicked.size,
  }
}

export type PlatformStatus = 'sent' | 'delivered' | 'bounced' | 'complained'
const RANK: Record<PlatformStatus, number> = { sent: 1, delivered: 2, bounced: 3, complained: 4 }

/** The furthest a send got on the platform ledger, keyed `campaignId:email` (lowercased). Opens and clicks
 *  imply delivered. A queued Space row with a match reads this instead of "Queued". */
export function platformStatusByRecipient(rows: readonly PlatformEventRow[]): Map<string, PlatformStatus> {
  const out = new Map<string, PlatformStatus>()
  for (const r of rows) {
    const email = (r.email ?? '').trim().toLowerCase()
    const raw = (r.event_type ?? '').trim().toLowerCase()
    const kind = (KINDS as readonly string[]).includes(raw) ? (raw as Kind) : ALIAS[raw]
    if (!email || !r.campaign_id || !kind) continue
    const status: PlatformStatus = kind === 'opened' || kind === 'clicked' ? 'delivered' : kind
    const key = `${r.campaign_id}:${email}`
    const was = out.get(key)
    if (!was || RANK[status] > RANK[was]) out.set(key, status)
  }
  return out
}
