// The unified "person" — one human gathered from the three identity records that
// describe them, joined by lowercased email (ADR-130, docs/NETWORK-CRM.md):
//   • contacts         — the CRM hub (lead → member)              [the anchor]
//   • profiles         — the member, if they have a login          [0..1]
//   • network_contacts — stewards' private captures (card scans)   [0..n]
// plus their behavioral trail — qr_scans + engagement_events (members) and the CRM
// pipeline (crm_deals / crm_activities). Powers the CRM "User Stats" page so an
// operator sees ONE grouped record and the path the person took through the system.
//
// Server-only: service-role (the crm/network tables aren't in the generated types),
// gated upstream by the /admin/marketing layout (staff web_role or Studio staff).
// Grouping is by email at READ time, so it works even before the stitch migration
// backfills the FK links.

import { createAdminClient } from '@/lib/supabase/admin'
import { cityFromMeta } from '@/lib/crm/contact-fields'
import type { ContactFunnelOrigin } from '@/lib/crm/contacts-roster-core'
import { parseFunnelContext } from '@/lib/onboarding/funnel-context'
import { escapeLike } from '@/lib/search-sanitize'
import { mergeSendHistory, type SendHistoryEntry } from '@/lib/crm/send-history'

function db() {
  return createAdminClient()
}

type Acquisition = { channel?: string; source?: string; campaign?: string; code?: string } | null

export type ContactCore = {
  id: string
  email: string
  displayName: string | null
  consentState: string
  engagementScore: number
  profileId: string | null
  source: string | null
  /** Stored at `meta.city` (the contacts row has no `city` column); staff-editable (ADR-379). */
  city: string | null
  acquisition: Acquisition
  funnelOrigin?: ContactFunnelOrigin | null
  firstSeenAt: string | null
  lastSeenAt: string | null
  createdAt: string | null
}

export type MemberRef = {
  id: string
  displayName: string
  handle: string
  avatarUrl: string | null
  city: string | null
  communityRole: string
  acquisition: Acquisition
  referred: boolean
  createdAt: string | null
}

export type Capture = {
  id: string
  ownerId: string
  ownerName: string | null
  source: string
  visibility: string
  status: string
  displayName: string | null
  email: string | null
  phone: string | null
  title: string | null
  company: string | null
  city: string | null
  invitedAt: string | null
  createdAt: string | null
  tags: string[]
  notes: { id: string; body: string; kind: string; createdAt: string | null }[]
}

type ScanEvent = { id: string; codeTitle: string | null; scannedAt: string }
type LedgerEvent = { id: string; source: string; eventType: string; createdAt: string }
type ContactActivity = { id: string; kind: string; body: string; createdAt: string }
type DealRef = { id: string; title: string; status: string; value: number; currency: string }

export type Person = {
  contact: ContactCore
  member: MemberRef | null
  captures: Capture[]
  scans: ScanEvent[]
  events: LedgerEvent[]
  activities: ContactActivity[]
  deals: DealRef[]
}

function asAcquisition(meta: unknown): Acquisition {
  const m = meta as Record<string, unknown> | null
  const a = m?.acquisition as Record<string, unknown> | undefined
  if (!a) return null
  return {
    channel: a.channel as string | undefined,
    source: a.source as string | undefined,
    campaign: a.campaign as string | undefined,
    code: a.code as string | undefined,
  }
}

/** Use the same validation as invite capture. Private persona answers and raw metadata stay here. */
function readFunnelOrigin(meta: unknown): ContactFunnelOrigin | null {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null
  const record = meta as Record<string, unknown>
  const raw = record.funnel
  const funnel = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? raw as Record<string, unknown>
    : {}
  const parsed = parseFunnelContext({
    get(key) {
      if (key === 'persona') return undefined
      const value = funnel[key]
      return typeof value === 'string' ? value : undefined
    },
  })
  const storedSource = record.lead_source
  const origin: ContactFunnelOrigin = {
    region: parsed.region?.name ?? null,
    area: parsed.area?.name ?? null,
    channel: parsed.channel,
    source: parsed.src ?? (typeof storedSource === 'string' ? parseFunnelContext({ src: storedSource }).src : null),
    utmSource: parsed.utm.source,
    utmMedium: parsed.utm.medium,
    utmCampaign: parsed.utm.campaign,
    utmContent: parsed.utm.content,
  }
  return Object.values(origin).some(Boolean) ? origin : null
}

function mapContactCore(c: Record<string, unknown>): ContactCore {
  return {
    id: String(c.id),
    email: String(c.email),
    displayName: (c.display_name as string) ?? null,
    consentState: (c.consent_state as string) ?? 'unknown',
    engagementScore: Number(c.engagement_score ?? 0),
    profileId: (c.profile_id as string) ?? null,
    source: (c.source as string) ?? null,
    city: cityFromMeta(c.meta),
    acquisition: asAcquisition(c.meta),
    firstSeenAt: (c.first_seen_at as string) ?? null,
    lastSeenAt: (c.last_seen_at as string) ?? null,
    createdAt: (c.created_at as string) ?? null,
  }
}

const CONTACT_COLS =
  'id, email, display_name, consent_state, engagement_score, profile_id, source, meta, first_seen_at, last_seen_at, created_at'

async function getContactCore(id: string): Promise<ContactCore | null> {
  const { data } = await db().from('contacts').select(CONTACT_COLS).eq('id', id).maybeSingle()
  return data ? mapContactCore(data as Record<string, unknown>) : null
}

/** Search the CRM by email or name. Powers the contacts list search box. */
export async function searchContacts(
  q: string,
  limit = 100,
  rootFunnelSpaceId: string | null = null,
): Promise<ContactCore[]> {
  const needle = q.replace(/[(),%]/g, ' ').trim()
  let query = db().from('contacts').select(`${CONTACT_COLS}, space_id`).order('created_at', { ascending: false }).limit(limit)
  if (needle) query = query.or(`email.ilike.%${needle}%,display_name.ilike.%${needle}%`)
  const { data } = await query
  return ((data ?? []) as Record<string, unknown>[]).map((row) => {
    const contact = mapContactCore(row)
    // The platform roster supplies the root id. Never inherit attribution by email across Spaces.
    if (rootFunnelSpaceId && row.space_id === rootFunnelSpaceId) {
      contact.funnelOrigin = readFunnelOrigin(row.meta)
    }
    return contact
  })
}

/** Gather everything that describes the person behind a CRM contact. */
export async function resolvePerson(contactId: string): Promise<Person | null> {
  const contact = await getContactCore(contactId)
  if (!contact) return null
  const email = contact.email.toLowerCase()

  const [member, captures, behavior, crm] = await Promise.all([
    contact.profileId ? loadMember(contact.profileId) : Promise.resolve(null),
    loadCaptures(email),
    contact.profileId ? loadBehavior(contact.profileId) : Promise.resolve({ scans: [], events: [] }),
    loadCrm(contactId, contact.profileId),
  ])

  return { contact, member, captures, scans: behavior.scans, events: behavior.events, ...crm }
}

async function loadMember(profileId: string): Promise<MemberRef | null> {
  const { data } = await db()
    .from('profiles')
    .select('id, display_name, handle, avatar_url, city, community_role, acquisition, referred_by_profile_id, created_at')
    .eq('id', profileId)
    .maybeSingle()
  if (!data) return null
  const p = data as Record<string, unknown>
  return {
    id: String(p.id),
    displayName: (p.display_name as string) ?? '',
    handle: (p.handle as string) ?? '',
    avatarUrl: (p.avatar_url as string) ?? null,
    city: (p.city as string) ?? null,
    communityRole: (p.community_role as string) ?? 'member',
    acquisition: asAcquisition({ acquisition: p.acquisition }),
    referred: !!p.referred_by_profile_id,
    createdAt: (p.created_at as string) ?? null,
  }
}

async function loadCaptures(email: string): Promise<Capture[]> {
  const { data } = await db()
    .from('network_contacts')
    .select(
      'id, owner_id, source, visibility, status, display_name, email, phone, title, company, city, invited_at, created_at',
    )
    // escapeLike: an email local-part can contain `_` / `%`, which are ILIKE wildcards — without escaping,
    // `john_doe@x.com` would also match `johnXdoe@x.com` and merge a DIFFERENT person's captures.
    .ilike('email', escapeLike(email))
    .order('created_at', { ascending: false })
  const rows = (data ?? []) as Record<string, unknown>[]
  if (rows.length === 0) return []

  const ids = rows.map((r) => String(r.id))
  const ownerIds = [...new Set(rows.map((r) => r.owner_id).filter(Boolean) as string[])]
  const [ownerMap, tagMap, noteMap] = await Promise.all([
    resolveNames(ownerIds),
    loadTags(ids),
    loadNotes(ids),
  ])

  return rows.map((r) => {
    const id = String(r.id)
    return {
      id,
      ownerId: String(r.owner_id),
      ownerName: ownerMap.get(String(r.owner_id)) ?? null,
      source: (r.source as string) ?? 'manual',
      visibility: (r.visibility as string) ?? 'private',
      status: (r.status as string) ?? 'new',
      displayName: (r.display_name as string) ?? null,
      email: (r.email as string) ?? null,
      phone: (r.phone as string) ?? null,
      title: (r.title as string) ?? null,
      company: (r.company as string) ?? null,
      city: (r.city as string) ?? null,
      invitedAt: (r.invited_at as string) ?? null,
      createdAt: (r.created_at as string) ?? null,
      tags: tagMap.get(id) ?? [],
      notes: noteMap.get(id) ?? [],
    }
  })
}

async function resolveNames(ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  if (ids.length === 0) return map
  const { data } = await db().from('profiles').select('id, display_name').in('id', ids)
  for (const p of (data ?? []) as Record<string, unknown>[]) map.set(String(p.id), (p.display_name as string) ?? '')
  return map
}

async function loadTags(captureIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  const { data } = await db().from('network_contact_tags').select('contact_id, tag').in('contact_id', captureIds)
  for (const t of (data ?? []) as Record<string, unknown>[]) {
    const cid = String(t.contact_id)
    map.set(cid, [...(map.get(cid) ?? []), String(t.tag)])
  }
  return map
}

async function loadNotes(captureIds: string[]): Promise<Map<string, Capture['notes']>> {
  const map = new Map<string, Capture['notes']>()
  const { data } = await db()
    .from('network_contact_notes')
    .select('id, contact_id, body, kind, created_at')
    .in('contact_id', captureIds)
    .order('created_at', { ascending: false })
  for (const n of (data ?? []) as Record<string, unknown>[]) {
    const cid = String(n.contact_id)
    const note = { id: String(n.id), body: String(n.body), kind: (n.kind as string) ?? 'note', createdAt: (n.created_at as string) ?? null }
    map.set(cid, [...(map.get(cid) ?? []), note])
  }
  return map
}

async function loadBehavior(profileId: string): Promise<{ scans: ScanEvent[]; events: LedgerEvent[] }> {
  const [scansRes, eventsRes] = await Promise.all([
    db()
      .from('qr_scans')
      .select('id, scanned_at, qr_codes!qr_code_id ( title )')
      .eq('profile_id', profileId)
      .order('scanned_at', { ascending: false })
      .limit(50),
    db()
      .from('engagement_events')
      .select('id, source, event_type, created_at')
      .eq('actor_profile_id', profileId)
      .order('created_at', { ascending: false })
      .limit(50),
  ])
  const scans: ScanEvent[] = ((scansRes.data ?? []) as Record<string, unknown>[]).map((s) => ({
    id: String(s.id),
    codeTitle: ((s.qr_codes as { title?: string } | null)?.title as string) ?? null,
    scannedAt: String(s.scanned_at),
  }))
  const events: LedgerEvent[] = ((eventsRes.data ?? []) as Record<string, unknown>[]).map((e) => ({
    id: String(e.id),
    source: (e.source as string) ?? 'system',
    eventType: (e.event_type as string) ?? 'event',
    createdAt: String(e.created_at),
  }))
  return { scans, events }
}

async function loadCrm(contactId: string, profileId: string | null): Promise<{ activities: ContactActivity[]; deals: DealRef[] }> {
  const orFilter = profileId ? `contact_id.eq.${contactId},profile_id.eq.${profileId}` : `contact_id.eq.${contactId}`
  const [actRes, dealRes] = await Promise.all([
    db()
      .from('crm_activities')
      .select('id, kind, body, created_at')
      .eq('contact_id', contactId)
      .order('created_at', { ascending: false }),
    db().from('crm_deals').select('id, title, status, value, currency').or(orFilter),
  ])
  const activities: ContactActivity[] = ((actRes.data ?? []) as Record<string, unknown>[]).map((a) => ({
    id: String(a.id),
    kind: (a.kind as string) ?? 'note',
    body: (a.body as string) ?? '',
    createdAt: String(a.created_at),
  }))
  const deals: DealRef[] = ((dealRes.data ?? []) as Record<string, unknown>[]).map((d) => ({
    id: String(d.id),
    title: (d.title as string) ?? 'Untitled',
    status: (d.status as string) ?? 'open',
    value: Number(d.value ?? 0),
    currency: (d.currency as string) ?? 'USD',
  }))
  return { activities, deals }
}

/**
 * Everything one address was sent, across the four logs (EMAIL-088): campaigns, the persona nurture, the automatic
 * follow-ups and the launch emails. Read only, newest 100 per log. A log that fails to read is left out and named in
 * `unread`, so the page can say the history is partial instead of showing a short list as the whole truth.
 */
export async function loadSendHistory(emailAddress: string, profileId: string | null): Promise<{ entries: SendHistoryEntry[]; unread: string[] }> {
  const email = emailAddress.trim().toLowerCase()
  const like = escapeLike(email)
  const unread: string[] = []
  const rowsOf = <T,>(name: string, res: { data: unknown; error: unknown }): T[] => {
    if (res.error) { unread.push(name); return [] }
    return (res.data ?? []) as T[]
  }

  const [campaignRes, nurtureRes, lifecycleRes, launchRes] = await Promise.all([
    db().from('outreach_sends').select('id, created_at, status, error, campaigns ( subject, topic, segment )').ilike('email', like).order('created_at', { ascending: false }).limit(100),
    db().from('nurture_enrollments').select('id, enrolled_at, last_sent_at, status, next_step_order, persona, nurture_sequences ( name )').ilike('email', like).order('enrolled_at', { ascending: false }).limit(100),
    db().from('lifecycle_send_log').select('id, kind, sent_at').eq('recipient', email).order('sent_at', { ascending: false }).limit(100),
    profileId
      ? db().from('space_launch').select('id').eq('owner_id', profileId).limit(50)
      : Promise.resolve({ data: [], error: null }),
  ])

  const launchIds = rowsOf<{ id: string }>('launch emails', launchRes).map((r) => r.id)
  const launchLogRes = launchIds.length
    ? await db().from('launch_email_log').select('id, trigger_kind, sent_at, message_ref').in('launch_id', launchIds).order('sent_at', { ascending: false }).limit(100)
    : { data: [], error: null }

  type One<T> = T | T[] | null
  const one = <T,>(v: One<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v)
  const entries = mergeSendHistory({
    campaigns: rowsOf<{ id: string; created_at: string; status: string; error: string | null; campaigns: One<{ subject: string | null; topic: string | null; segment: string | null }> }>('campaigns', campaignRes).map((r) => {
      const c = one(r.campaigns)
      return { id: r.id, created_at: r.created_at, status: r.status, error: r.error, subject: c?.subject ?? null, topic: c?.topic ?? null, segment: c?.segment ?? null }
    }),
    nurture: rowsOf<{ id: string; enrolled_at: string; last_sent_at: string | null; status: string; next_step_order: number; persona: string; nurture_sequences: One<{ name: string | null }> }>('nurture', nurtureRes).map((r) => ({
      id: r.id, enrolled_at: r.enrolled_at, last_sent_at: r.last_sent_at, status: r.status, next_step_order: r.next_step_order, persona: r.persona, sequence_name: one(r.nurture_sequences)?.name ?? null,
    })),
    lifecycle: rowsOf<{ id: string; kind: string; sent_at: string }>('automatic emails', lifecycleRes),
    launch: rowsOf<{ id: string; trigger_kind: string; sent_at: string; message_ref: string | null }>('launch emails', launchLogRes),
  })
  return { entries, unread: [...new Set(unread)] }
}
