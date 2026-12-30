'use server'

import { getCallerProfile } from '@/lib/auth'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { createClient } from '@/lib/supabase/server'
import { readCampaignProviderPage } from '@/lib/spaces/email-analytics'

// Read only. Delivery, an open signal and a clicked link are independent observations.
// Keep the provider payload, raw links and unrelated recipients off the client.
const statusOrder = ['unknown', 'queued', 'suppressed', 'failed', 'sent', 'delivered', 'bounced', 'complained'] as const
type Delivery = (typeof statusOrder)[number]
export type RecipientFilter = 'all' | 'delivered' | 'opened' | 'clicked' | 'issues'
export type Recipient = { email: string; status: Delivery; opened: boolean; clicked: boolean }
export type RecipientReport = {
  rows: Recipient[]
  counts: Record<RecipientFilter, number>
  page: number
  pages: number
}

const normalize = (email: string) => email.trim().toLowerCase()
const issue = (r: Recipient) => ['failed', 'suppressed', 'bounced', 'complained'].includes(r.status)
const pageSize = 25

/** PostgREST caps individual reads. Walk a stable order and reject interrupted or oversized reads
 *  instead of displaying a partial list as complete. */
async function walk<T>(
  read: (first: number, last: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  visit: (row: T) => void,
) {
  for (let start = 0; start <= 100_000; start += 500) {
    const { data, error } = await read(start, start + 499)
    if (error || !data || (start === 100_000 && data.length)) throw new Error('Incomplete campaign report')
    data.forEach(visit)
    if (data.length < 500) return
  }
}

export async function campaignRecipients(
  slug: string,
  spaceId: string,
  campaignId: string,
  filter: RecipientFilter = 'all',
  search = '',
  page = 1,
): Promise<RecipientReport | null> {
  if (![slug, spaceId, campaignId].every(v => typeof v === 'string' && v.length && v.length <= 160)
    || !['all', 'delivered', 'opened', 'clicked', 'issues'].includes(filter)
    || typeof search !== 'string' || search.length > 254 || !Number.isSafeInteger(page) || page < 1) return null
  try {
    if (!(await getCallerProfile())?.id) return null
    const app = await resolveEmailApp(slug)
    if (!app || app.readOnly || app.locked || app.space.id !== spaceId || app.space.status !== 'active') return null
    const db = await createClient()
    const { data: own, error } = await db.from('campaigns').select('id')
      .eq('space_id', spaceId).eq('id', campaignId).in('status', ['sending', 'sent']).maybeSingle()
    if (error || !own) return null

    const recipients = new Map<string, Recipient>()
    const record = (address: string, kind: string) => {
      const email = normalize(address)
      if (!email) return
      const row = recipients.get(email) ?? { email, status: 'unknown', opened: false, clicked: false }
      const event = kind.trim().toLowerCase().replace(/^email\./, '')
      if (event === 'open' || event === 'opened') row.opened = true
      else if (event === 'click' || event === 'clicked') row.clicked = true
      else {
        const status = event === 'bounce' ? 'bounced' : event === 'complaint' ? 'complained' : event
        const rank = statusOrder.findIndex(s => s === status)
        if (rank < 0) return
        if (rank > statusOrder.indexOf(row.status)) row.status = statusOrder[rank]!
      }
      recipients.set(email, row)
    }

    await walk(
      (first, last) => db.from('outreach_sends').select('email,status')
        .eq('space_id', spaceId).eq('campaign_id', campaignId).order('id').range(first, last),
      row => record(row.email, row.status),
    )
    // The send, rather than the event's optional copy of its address, identifies the recipient.
    await walk(
      (first, last) => db.from('space_email_events').select('kind,contact_email,outreach_sends!inner(email)')
        .eq('space_id', spaceId).eq('outreach_sends.space_id', spaceId)
        .eq('outreach_sends.campaign_id', campaignId).order('id').range(first, last),
      row => {
        const email = row.outreach_sends?.email
        if (email && (!row.contact_email || normalize(row.contact_email) === normalize(email))) record(email, row.kind)
      },
    )
    // House campaigns may also have provider events without a Space event. The campaign ID is
    // unique and has already been checked against the active Space above.
    await walk(
      (first, last) => readCampaignProviderPage(slug, spaceId, campaignId, first, last),
      row => record(row.email, row.event_type),
    )

    const query = normalize(search)
    const counts = { all: 0, delivered: 0, opened: 0, clicked: 0, issues: 0 }
    const matches = Array.from(recipients.values()).filter(r => {
      if (!r.email.includes(query)) return false
      const flags = { all: true, delivered: r.status === 'delivered', opened: r.opened, clicked: r.clicked, issues: issue(r) }
      for (const k of Object.keys(flags) as RecipientFilter[]) if (flags[k]) counts[k]++
      return flags[filter]
    }).sort((a, b) => a.email.localeCompare(b.email))
    const pages = Math.max(1, Math.ceil(matches.length / pageSize))
    const current = Math.min(page, pages)
    return { counts, page: current, pages, rows: matches.slice((current - 1) * pageSize, current * pageSize) }
  } catch {
    return null
  }
}
