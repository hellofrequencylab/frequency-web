import 'server-only'

// WHAT WENT OUT (owner 2026-12-03: "Where can I see the marketing emails that have gone out"). One list, newest
// first, of every email Frequency sent to people on purpose:
//   - campaigns (one email to an audience), counted per PERSON from the delivery ledger through the one shared
//     reading (lib/email-studio/campaign-delivery-read.ts), so these numbers match every other Marketing screen;
//   - personal outreach sequences (Daniel's one-to-one drips, LIVE-2930), which never touch the campaigns table:
//     each send is a conversation message, so a day's sends of one sequence become one row, with who got it,
//     who replied, and who clicked a link (their /q short links log every click).
// FAIL-SAFE throughout: a read that fails drops its rows, never the page.

import { createAdminClient } from '@/lib/supabase/admin'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { dripLinkSourceTag } from '@/lib/spaces/drip-merge'
import { HOME_TZ } from '@/lib/time/home-zone'
import { readCampaignTallies } from '@/lib/email-studio/campaign-delivery-read'
import type { DeliveryTally } from '@/lib/email-studio/campaign-delivery'
import { audienceLabel, pickedAudienceIds } from '@/lib/messaging/audience-label'
import type { MessagingCampaignItem } from '@/lib/messaging/console'

/** One person who got a personal outreach email. */
export interface OutreachRecipient {
  name: string | null
  email: string
  sentAt: string
  conversationId: string
  replied: boolean
  clicked: boolean
}

export interface SentItem {
  kind: 'campaign' | 'outreach'
  /** Stable list key. */
  key: string
  /** The campaign id (campaign rows), for opening the email and its people. */
  campaignId: string | null
  title: string
  sentAt: string
  audience: string
  /** Campaign rows: people-level delivery numbers. Null for outreach rows. */
  tally: DeliveryTally | null
  /** Outreach rows. */
  recipients: OutreachRecipient[]
}

type Row = Record<string, unknown>
type Q = PromiseLike<{ data: Row[] | null; error: unknown }> & {
  eq: (c: string, v: unknown) => Q
  in: (c: string, v: string[]) => Q
  not: (c: string, op: string, v: unknown) => Q
  order: (c: string, o: { ascending: boolean }) => Q
  limit: (n: number) => Q
}
const db = () => createAdminClient() as unknown as { from: (t: string) => { select: (c: string) => Q } }
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const CHUNK = 100

async function readIn(table: string, cols: string, col: string, ids: string[], extra?: (q: Q) => Q): Promise<Row[]> {
  const out: Row[] = []
  for (let i = 0; i < ids.length; i += CHUNK) {
    let q = db().from(table).select(cols).in(col, ids.slice(i, i + CHUNK))
    if (extra) q = extra(q)
    const { data, error } = await q
    if (!error && data) out.push(...data)
  }
  return out
}

/** Names for the people a hand-picked audience names (profile display names, contact names or emails). */
async function readPickedNames(segments: string[]): Promise<Map<string, string>> {
  const profileIds = new Set<string>()
  const contactIds = new Set<string>()
  for (const s of segments) {
    const picked = pickedAudienceIds(s)
    if (!picked) continue
    for (const id of picked.ids.slice(0, 3)) (picked.kind === 'profiles' ? profileIds : contactIds).add(id)
  }
  const names = new Map<string, string>()
  try {
    const [profiles, contacts] = await Promise.all([
      readIn('profiles', 'id, display_name', 'id', [...profileIds]),
      readIn('contacts', 'id, display_name, email', 'id', [...contactIds]),
    ])
    for (const p of profiles) if (str(p.display_name)) names.set(String(p.id), str(p.display_name)!)
    for (const c of contacts) {
      const n = str(c.display_name) ?? str(c.email)
      if (n) names.set(String(c.id), n)
    }
  } catch {
    /* fail-safe */
  }
  return names
}

/** The Pacific calendar day of an instant, for grouping a day's outreach sends. */
function pacificDay(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: HOME_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}

/** Personal outreach sends of the platform Space's sequences, one row per sequence per Pacific day. */
async function readOutreachSends(): Promise<SentItem[]> {
  try {
    const rootId = await loadRootSpaceId()
    if (!rootId) return []
    const { data: seqs } = await db().from('space_drip_sequences').select('id, name').eq('space_id', rootId)
    const seqRows = seqs ?? []
    if (!seqRows.length) return []
    const seqName = new Map(seqRows.map((s) => [String(s.id), str(s.name) ?? 'Outreach sequence']))
    const enrollments = await readIn('space_drip_enrollments', 'id, sequence_id, email, context, conversation_id', 'sequence_id', [...seqName.keys()], (q) =>
      q.not('conversation_id', 'is', null),
    )
    if (!enrollments.length) return []
    const convIds = enrollments.map((e) => String(e.conversation_id))
    const [messages, links] = await Promise.all([
      readIn('comms_messages', 'conversation_id, direction, is_internal, occurred_at', 'conversation_id', convIds, (q) => q.eq('is_internal', false)),
      readIn('qr_codes', 'title, scan_count', 'source_tag', [...seqName.keys()].map(dripLinkSourceTag)),
    ])
    const clickedEnrollments = new Set<string>()
    for (const l of links) {
      const m = /^Outreach (\S+) step/.exec(String(l.title ?? ''))
      if (m && Number(l.scan_count ?? 0) > 0) clickedEnrollments.add(m[1])
    }
    const byConv = new Map<string, Row[]>()
    for (const m of messages) {
      const k = String(m.conversation_id)
      const list = byConv.get(k) ?? []
      list.push(m)
      byConv.set(k, list)
    }

    const groups = new Map<string, SentItem>()
    for (const e of enrollments) {
      const conv = String(e.conversation_id)
      const ctx = (e.context && typeof e.context === 'object' ? e.context : {}) as Row
      const msgs = (byConv.get(conv) ?? []).slice().sort((a, b) => String(a.occurred_at).localeCompare(String(b.occurred_at)))
      const firstOut = msgs.find((m) => m.direction === 'outbound')
      const replied = !!firstOut && msgs.some((m) => m.direction === 'inbound' && String(m.occurred_at) > String(firstOut.occurred_at))
      for (const m of msgs) {
        if (m.direction !== 'outbound') continue
        const at = String(m.occurred_at)
        const seqId = String(e.sequence_id)
        const key = `outreach:${seqId}:${pacificDay(at)}`
        const item = groups.get(key) ?? {
          kind: 'outreach' as const,
          key,
          campaignId: null,
          title: seqName.get(seqId) ?? 'Outreach sequence',
          sentAt: at,
          audience: 'People picked from Deals, one to one',
          tally: null,
          recipients: [],
        }
        if (at < item.sentAt) item.sentAt = at
        item.recipients.push({
          name: str(ctx.name),
          email: String(e.email ?? ''),
          sentAt: at,
          conversationId: conv,
          replied,
          clicked: clickedEnrollments.has(String(e.id)),
        })
        groups.set(key, item)
      }
    }
    return [...groups.values()]
  } catch {
    return []
  }
}

/** Everything that went out, newest first (sent campaigns with people-level numbers, and outreach sends), plus
 *  every listed campaign's audience in plain words (drafts read it too). */
export async function getSentLog(
  campaigns: MessagingCampaignItem[],
  segmentNames: ReadonlyMap<string, string> = new Map(),
): Promise<{ items: SentItem[]; audienceById: Record<string, string> }> {
  const sent = campaigns.filter((c) => c.status === 'sent' && c.sentAt)
  const [tallies, names, outreach] = await Promise.all([
    readCampaignTallies(sent.map((c) => c.id)),
    readPickedNames(campaigns.map((c) => c.segment)),
    readOutreachSends(),
  ])
  const audienceById: Record<string, string> = {}
  for (const c of campaigns) audienceById[c.id] = audienceLabel(c.segment, names, segmentNames)
  const campaignItems: SentItem[] = sent.map((c) => {
    const tally = tallies.get(c.id) ?? null
    // An old send with neither send rows nor events still went to the count it recorded.
    const fixed = tally && tally.recipients === 0 && c.recipientCount > 0 ? { ...tally, recipients: c.recipientCount } : tally
    return {
      kind: 'campaign',
      key: `campaign:${c.id}`,
      campaignId: c.id,
      title: c.name.trim() || 'Untitled email',
      sentAt: c.sentAt as string,
      audience: audienceById[c.id],
      tally: fixed,
      recipients: [],
    }
  })
  const items = [...campaignItems, ...outreach].sort((a, b) => Date.parse(b.sentAt) - Date.parse(a.sentAt))
  return { items, audienceById }
}
