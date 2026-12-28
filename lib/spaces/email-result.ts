import 'server-only'
import { HOME_TZ } from '@/lib/time/home-zone'
// ONE EMAIL'S RESULTS (EMAIL-197, canvas D8 "Results of one email" / P8). What one sent email brought (RSVPs, Circle
// joins, purchases and bookings, credited by the outcomes read), then clicks, replies, delivery and bounces from both
// ledgers it can be on, the links people clicked, and who clicked, who did not, who bounced. Every read is gated on
// reading this Space's email and fail-safe; the page draws "Could not load" on null.

import { listSpaceCampaigns } from '@/lib/spaces/campaigns'
import { loadSpaceEmailOutcomes } from '@/lib/spaces/email-outcomes'
import { oneCampaignLedger } from '@/lib/spaces/email-analytics'
import { foldOneEmail, sentLine, type OneEmailPerson } from '@/lib/spaces/email-result-core'

export interface ResultPerson {
  email: string
  name: string | null
  what: string
}

export interface EmailResultView {
  id: string
  subject: string
  sentLine: string
  sending: boolean
  brought: { rsvps: number; joins: number; bought: number }
  clicked: number
  replied: number | null
  reached: number
  delivered: number | null
  bounced: number
  links: { label: string; count: number }[]
  people: { clicked: ResultPerson[]; quiet: ResultPerson[]; bounced: ResultPerson[] }
}

export async function loadEmailResult(spaceId: string, id: string, withReplies: boolean, timeZone: string | null): Promise<EmailResultView | null> {
  const campaigns = await listSpaceCampaigns(spaceId)
  const c = campaigns.find((x) => x.id === id && (x.status === 'sent' || x.status === 'sending'))
  if (!c) return null
  const [ledger, outcomes, replies] = await Promise.all([
    oneCampaignLedger(spaceId, id),
    loadSpaceEmailOutcomes(spaceId).catch(() => ({ rows: [], clicks: 0 })),
    withReplies ? import('@/lib/comms/campaign-responses').then((m) => m.campaignResponses(spaceId, [id])).catch(() => null) : Promise.resolve(null),
  ])
  if (!ledger) return null
  const fold = foldOneEmail(ledger.sends, ledger.events)
  const o = outcomes.rows.find((r) => r.campaignId === id)
  const person = (what: (p: OneEmailPerson) => string) => (p: OneEmailPerson): ResultPerson => ({ email: p.email, name: ledger.names.get(p.email) ?? null, what: what(p) })
  return {
    id,
    subject: c.subject || 'Untitled email',
    sentLine: c.status === 'sending' ? 'Sending now' : sentLine(c.sentAt, c.recipientCount, timeZone ?? HOME_TZ),
    sending: c.status === 'sending',
    brought: { rsvps: o?.rsvps ?? 0, joins: o?.joins ?? 0, bought: (o?.bookings ?? 0) + (o?.purchases ?? 0) },
    clicked: fold.clicked,
    replied: replies ? replies.get(id) ?? 0 : null,
    reached: Math.max(fold.reached, c.recipientCount),
    delivered: fold.delivered,
    bounced: fold.bounced,
    links: fold.links,
    people: {
      clicked: fold.clickers.map(person((p) => (p.link ? `Clicked ${p.link}` : 'Clicked a link'))),
      quiet: fold.quiet.map(person(() => 'Got it, no click yet')),
      bounced: fold.bouncers.map(person(() => 'This address bounced')),
    },
  }
}
