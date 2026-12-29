import 'server-only'
import { HOME_TZ } from '@/lib/time/home-zone'
// ONE EMAIL'S RESULTS (EMAIL-197, canvas D8 "Results of one email" / P8). What one sent email brought (RSVPs, Circle
// joins, purchases and bookings, credited by the outcomes read), then clicks, replies, delivery and bounces from both
// ledgers it can be on, the links people clicked, and who clicked, who did not, who bounced. Every read is gated on
// reading this Space's email and fail-safe; the page draws "Could not load" on null.

import { listSpaceCampaigns } from '@/lib/spaces/campaigns'
import { loadSpaceEmailOutcomes } from '@/lib/spaces/email-outcomes'
import { oneCampaignLedger, sentCampaignContent } from '@/lib/spaces/email-analytics'
import { almostEmails, foldOneEmail, followUpEmails, markClicks, sentLine, tooEarly, wentOutLine, type OneEmailPerson } from '@/lib/spaces/email-result-core'
import { campaignActedEmails } from '@/lib/spaces/email-outcomes'
import { compileBlockCampaign } from '@/lib/spaces/block-campaign'
import { renderCampaignHtml } from '@/lib/spaces/campaign-html'
import { normalizeCampaignLook } from '@/lib/spaces/campaign-look'
import { spaceEmailBrand } from '@/lib/spaces/email-colors'
import { getSpaceById } from '@/lib/spaces/store'
import { applyMergeTags } from '@/lib/email-studio/render'
import { MERGE_TAG_DEFAULT_FALLBACKS } from '@/lib/email-studio/types'

export interface ResultPerson {
  email: string
  name: string | null
  what: string
  /** EMAIL-221: every link they clicked (D8c filters by one). */
  links?: string[]
  /** EMAIL-221: the conversation their reply started, so Message opens it. */
  conversationId?: string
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
  people: { clicked: ResultPerson[]; quiet: ResultPerson[]; bounced: ResultPerson[]; replied: ResultPerson[] | null }
  /** EMAIL-221: everyone it reached who did not click (bounces left out), whole, for "Send it again". */
  quietCount: number
  /** EMAIL-222 (D8 / P8c): the email as it went out, with a count beside each clicked link. Null when it cannot be drawn. */
  mapHtml: string | null
  /** EMAIL-235 (canvas S6 / S6b): who clicked and has not said yes, booked, joined or bought from it. Null when the
   *  outcomes cannot be read (then no nudge is offered). */
  almost: { count: number; people: ResultPerson[] } | null
  /** EMAIL-235 (S6a): under a day old, so it is too early to say what it brought, and the words for when it went. */
  early: { yes: boolean; line: string }
}

/** EMAIL-222: draw one sent email the way it went out (designed or plain, the Space's brand and look), then mark
 *  its clicked links. Null when it cannot be read or compiles to nothing. Never throws. */
async function clickMap(spaceId: string, id: string, links: { label: string; count: number }[]): Promise<string | null> {
  try {
    const [content, space] = await Promise.all([sentCampaignContent(spaceId, id), getSpaceById(spaceId)])
    if (!content) return null
    const brand = space ? spaceEmailBrand(space) : undefined
    const look = normalizeCampaignLook(content.look)
    const designed = !content.body.trim() && content.blockJson
      ? await compileBlockCampaign({ blockJson: content.blockJson, subject: content.subject, preheader: content.preheader, brand, look })
      : null
    const html = designed?.html ?? (content.body.trim() ? renderCampaignHtml(content.body, { brand, preheader: content.preheader, look }) : '')
    // EMAIL-233: each reader got their own name; the map shows the words everyone's fallback reads ("Hi there"),
    // never a raw {{contact.first_name}} tag.
    const filled = html ? applyMergeTags(html, {}, { fallbacks: MERGE_TAG_DEFAULT_FALLBACKS }) : ''
    return filled ? markClicks(filled, new Map(links.map((l) => [l.label, l.count]))) : null
  } catch {
    return null
  }
}

export async function loadEmailResult(spaceId: string, id: string, withReplies: boolean, timeZone: string | null): Promise<EmailResultView | null> {
  const campaigns = await listSpaceCampaigns(spaceId)
  const c = campaigns.find((x) => x.id === id && (x.status === 'sent' || x.status === 'sending'))
  if (!c) return null
  const [ledger, outcomes, replies, repliers] = await Promise.all([
    oneCampaignLedger(spaceId, id),
    loadSpaceEmailOutcomes(spaceId).catch(() => ({ rows: [], clicks: 0 })),
    withReplies ? import('@/lib/comms/campaign-responses').then((m) => m.campaignResponses(spaceId, [id])).catch(() => null) : Promise.resolve(null),
    withReplies ? import('@/lib/comms/campaign-responses').then((m) => m.campaignRepliers(spaceId, id)).catch(() => null) : Promise.resolve(null),
  ])
  if (!ledger) return null
  const fold = foldOneEmail(ledger.sends, ledger.events)
  const mapHtml = await clickMap(spaceId, id, fold.links)
  const quietCount = foldOneEmail(ledger.sends, ledger.events, Infinity).quiet.length
  const acted = await campaignActedEmails(spaceId, id).catch(() => null)
  const almostSet = acted ? almostEmails(followUpEmails(ledger.sends, ledger.events, 'clicked', null), acted) : null
  const now = Date.now()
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
      clicked: fold.clickers.map((p) => ({ ...person((x) => (x.link ? `Clicked ${x.link}` : 'Clicked a link'))(p), links: fold.clickedLinks.get(p.email) ?? [] })),
      quiet: fold.quiet.map(person(() => 'Got it, no click yet')),
      bounced: fold.bouncers.map(person(() => 'This address bounced')),
      replied: repliers ? repliers.map((r) => ({ email: r.email, name: r.name ?? ledger.names.get(r.email) ?? null, what: 'Replied. It is in Messages', conversationId: r.conversationId })) : null,
    },
    quietCount,
    mapHtml,
    almost: almostSet
      ? { count: almostSet.size, people: [...almostSet].slice(0, 50).map((email) => ({ email, name: ledger.names.get(email) ?? null, what: 'Clicked, has not booked' })) }
      : null,
    early: { yes: tooEarly(c.sentAt, c.status === 'sending', now), line: wentOutLine(c.sentAt, c.status === 'sending', now) },
  }
}
