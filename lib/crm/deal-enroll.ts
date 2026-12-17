import 'server-only'

import { createAdminClient } from '@/lib/supabase/admin'
import { log, briefError } from '@/lib/log'
import { canEmailContact } from '@/lib/crm/contact-consent'
import { captureLead } from '@/lib/crm/lead-capture'
import { spaceContactIdByEmail } from '@/lib/crm/deal-email'
import { FOUNDER_SEQUENCES } from '@/lib/crm/founder-outreach-copy'
import { CREATOR_CALL_SPACE_SLUG, CREATOR_CALL_URL } from '@/lib/events/creator-call'
import { isLivePrivateDraft } from '@/lib/events/private-draft'
import { dripMergeValues } from '@/lib/spaces/drip-merge'
import { checkDripDraft, dripEditKeys, dripStepDraft } from '@/lib/spaces/drip-check'
import { enrollContactsInSequence } from '@/lib/spaces/drip-enroll'
import { completeText } from '@/lib/ai/complete'
import { withVoice } from '@/lib/ai/voice'
import { aiAvailable, featureOverBudget } from '@/lib/ai/usage'
import { aiRateLimited } from '@/lib/ai/rate-limit'
import {
  VERA_LINE_SYSTEM,
  claimTokensInNotes,
  cleanPersonalLine,
  dealPersonName,
  enrollContext,
  founderKeyForSequenceName,
  holdReason,
  isLeadStage,
  openerFromNotes,
  screenDeal,
  veraLinePrompt,
  type DealEnrollFacts,
  type DealHoldReason,
  type DealSkipReason,
  type FounderKey,
} from './deal-enroll-core'

// ENROLL FROM DEALS, THE READS AND THE ONE WRITE (LIVE-2937, founder outreach funnel 2026-12-02).
//
// The review queue in the Space automation console reads its rows here: the Space's open Deals in the Lead
// stage whose source fits the sequence, not already in a sequence, with an address the person published and
// not unsubscribed or suppressed, each with a draft personal line from the Deal's notes and the facts the
// first email's merge fields need. Enrolling writes space_drip_enrollments rows with personal_line and
// context through enrollContactsInSequence, for the rows the person approved and nothing else.
//
// NOTHING HERE SENDS. The drip runner's personal path sends the steps later, in its window and under its
// cap, re-running every consent gate. A sequence that is off or not personal enrolls nobody.
//
// authz-delegated: every function takes a Space id the caller's action has already gated
// (requireAutomationEditor in lib/spaces/automation.ts) and binds every read and write to that space_id.

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'
const MAX_DEALS = 300

type Row = Record<string, unknown>
type Q = {
  eq: (k: string, v: string) => Q
  in: (k: string, v: string[]) => Q
  is: (k: string, v: null) => Q
  order: (k: string, o: { ascending: boolean }) => Q
  limit: (n: number) => Q
  maybeSingle: () => Promise<{ data: Row | null; error?: unknown }>
  then: Promise<{ data: Row[] | null; error?: unknown }>['then']
}
type Loose = {
  from: (t: string) => {
    select: (c: string) => Q
    update: (row: Row) => Q
  }
}
const db = () => createAdminClient() as unknown as Loose
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** One person in the review queue. */
export interface DealQueueRow {
  dealId: string
  title: string
  name: string | null
  email: string
  source: string | null
  /** The draft line from the notes ('' when the notes hold nothing, which holds the row). */
  line: string
  /** The merge-field facts the enrollment will carry (first_name, event_name, claim_link, ...). */
  context: Record<string, string>
  hold: DealHoldReason | null
  /** A place, not a person who hosts: "creator" is wrong for them (the email check reads it). */
  venue: boolean
}

/** The queue for one sequence. */
export interface DealQueue {
  sequence: { id: string; name: string; enabled: boolean; personal: boolean; key: FounderKey | null }
  firstStep: { stepOrder: number; subject: string; body: string } | null
  /** Frequency itself is writing (the root Space): the email check holds Daniel's voice rules (LIVE-3052). */
  frequencyVoice: boolean
  callLink: string
  /** Lead-stage open Deals by source, for the source filter. */
  sources: { source: string; count: number }[]
  rows: DealQueueRow[]
  skipped: Partial<Record<DealSkipReason, number>>
}

async function readSequence(spaceId: string, sequenceId: string) {
  const { data: seq } = await db()
    .from('space_drip_sequences')
    .select('id, name, enabled, mode')
    .eq('id', sequenceId)
    .eq('space_id', spaceId)
    .maybeSingle()
  if (!seq) return null
  const { data: steps } = await db()
    .from('space_drip_steps')
    .select('step_order, subject, body, enabled')
    .eq('space_id', spaceId)
    .eq('sequence_id', sequenceId)
    .order('step_order', { ascending: true })
  const first = (steps ?? []).find((s) => s.enabled !== false) ?? null
  const name = String(seq.name ?? '')
  return {
    sequence: {
      id: String(seq.id),
      name,
      enabled: seq.enabled !== false,
      personal: seq.mode === 'personal',
      key: founderKeyForSequenceName(name, FOUNDER_SEQUENCES),
    },
    firstStep: first ? { stepOrder: Number(first.step_order) || 1, subject: String(first.subject ?? ''), body: String(first.body ?? '') } : null,
    frequencyVoice: await isFrequencySpace(spaceId),
  }
}

/** True for Frequency's own root Space, whose outreach is Daniel writing (lib/events/creator-call.ts). */
async function isFrequencySpace(spaceId: string): Promise<boolean> {
  try {
    const { data } = await db().from('spaces').select('slug').eq('id', spaceId).maybeSingle()
    return data?.slug === CREATOR_CALL_SPACE_SLUG
  } catch {
    return true // fail toward the stricter check
  }
}

/** Every open Deal in the Space with what the screen needs: contact, notes, and the event its claim link names. */
async function readDealFacts(spaceId: string, dealIds?: string[]): Promise<DealEnrollFacts[]> {
  let q = db()
    .from('crm_deals')
    .select('id, title, source, stage_id, status, contact_id, contact_name')
    .eq('space_id', spaceId)
    .eq('status', 'open')
  if (dealIds) q = q.in('id', dealIds)
  const { data: deals } = await q.order('created_at', { ascending: true }).limit(MAX_DEALS)
  const list = deals ?? []
  if (list.length === 0) return []
  const ids = list.map((d) => String(d.id))
  const contactIds = [...new Set(list.map((d) => str(d.contact_id)).filter((v): v is string => !!v))]

  const [contactsRes, plansRes] = await Promise.all([
    contactIds.length
      ? db().from('contacts').select('id, email, display_name, consent_state').eq('space_id', spaceId).in('id', contactIds)
      : Promise.resolve({ data: [] as Row[] }),
    db().from('space_plans').select('deal_id, notes').eq('space_id', spaceId).in('deal_id', ids).is('archived_at', null),
  ])
  const contacts = new Map((contactsRes.data ?? []).map((c) => [String(c.id), c]))
  const notesByDeal = new Map<string, string>()
  for (const p of plansRes.data ?? []) {
    const n = str(p.notes)
    if (!n) continue
    const key = String(p.deal_id)
    notesByDeal.set(key, notesByDeal.has(key) ? `${notesByDeal.get(key)}\n${n}` : n)
  }

  // The found event each Deal's notes link to: the first claim token whose event we hold.
  const tokens = [...new Set([...notesByDeal.values()].flatMap((n) => claimTokensInNotes(n)))]
  const events = new Map<string, Row>()
  if (tokens.length) {
    const { data } = await db().from('events').select('title, claim_token, claimed_at, organizer_contact, starts_at, removed_at, visibility, details').in('claim_token', tokens)
    for (const e of data ?? []) events.set(String(e.claim_token), e)
  }

  return list.map((d) => {
    const contact = contacts.get(String(d.contact_id ?? '')) ?? null
    const notes = notesByDeal.get(String(d.id)) ?? null
    const ev = claimTokensInNotes(notes).map((t) => events.get(t)).find(Boolean) ?? null
    return {
      dealId: String(d.id),
      title: String(d.title ?? ''),
      source: str(d.source),
      stageId: str(d.stage_id),
      status: String(d.status ?? ''),
      contactId: contact ? String(contact.id) : null,
      contactEmail: str(contact?.email),
      contactName: str(contact?.display_name),
      contactConsent: str(contact?.consent_state),
      dealContactName: str(d.contact_name),
      notes,
      event: ev
        ? {
            title: String(ev.title ?? ''),
            claimToken: String(ev.claim_token),
            claimedAt: str(ev.claimed_at),
            organizerContact: str(ev.organizer_contact),
            startsAt: str(ev.starts_at),
            removedAt: str(ev.removed_at),
            privateDraft: isLivePrivateDraft(ev.details, str(ev.visibility)),
          }
        : null,
    }
  })
}

/** Addresses already in this sequence (any status) or live in any of the Space's sequences, and their contacts. */
async function readEnrolled(spaceId: string, sequenceId: string) {
  const { data } = await db().from('space_drip_enrollments').select('sequence_id, contact_id, email, status').eq('space_id', spaceId)
  const emails = new Set<string>()
  const contactIds = new Set<string>()
  for (const e of data ?? []) {
    const live = e.status === 'enrolled' || e.status === 'sending'
    if (e.sequence_id !== sequenceId && !live) continue
    const em = str(e.email)?.toLowerCase()
    if (em) emails.add(em)
    const c = str(e.contact_id)
    if (c) contactIds.add(c)
  }
  return { emails, contactIds }
}

/** The addresses the transactional consent bar refuses (suppressed, bounced, unsubscribed). Fail-closed. */
async function refusedAddresses(spaceId: string, emails: string[]): Promise<Set<string>> {
  const out = new Set<string>()
  for (let i = 0; i < emails.length; i += 10) {
    const chunk = emails.slice(i, i + 10)
    const verdicts = await Promise.all(
      chunk.map((e) => canEmailContact(e, 'transactional', spaceId).then((v) => v.allowed, () => false)),
    )
    chunk.forEach((e, j) => {
      if (!verdicts[j]) out.add(e)
    })
  }
  return out
}

/** Screen the Deals for a sequence and build each person's row. Shared by the queue and the enroll. */
async function screen(spaceId: string, sequenceId: string, key: FounderKey | null, source: string | null, dealIds?: string[]) {
  const [facts, stagesRes, enrolled] = await Promise.all([
    readDealFacts(spaceId, dealIds),
    db().from('crm_stages').select('id, name, kind, sort_order').eq('space_id', spaceId),
    readEnrolled(spaceId, sequenceId),
  ])
  const stages = (stagesRes.data ?? []) as { id: string; name: string; kind: string; sort_order: number | null }[]

  // First pass without the consent check, to learn which addresses need one.
  const base = { key, source, stages, enrolledEmails: enrolled.emails, enrolledContactIds: enrolled.contactIds }
  const prelim = facts.map((f) => ({ f, r: screenDeal(f, { ...base, suppressed: new Set() }) }))
  const toCheck = prelim.flatMap(({ r }) => ('email' in r ? [r.email] : []))
  const suppressed = await refusedAddresses(spaceId, [...new Set(toCheck)])

  const sources = new Map<string, number>()
  for (const f of facts) {
    if (f.status !== 'open' || !isLeadStage(stages, f.stageId)) continue
    const s = f.source ?? 'none'
    sources.set(s, (sources.get(s) ?? 0) + 1)
  }

  const skipped: Partial<Record<DealSkipReason, number>> = {}
  const passed: { f: DealEnrollFacts; email: string }[] = []
  for (const f of facts) {
    const r = screenDeal(f, { ...base, suppressed })
    if ('skip' in r) skipped[r.skip] = (skipped[r.skip] ?? 0) + 1
    else passed.push({ f, email: r.email })
  }
  return {
    passed,
    skipped,
    sources: [...sources.entries()].map(([s, count]) => ({ source: s, count })).sort((a, b) => b.count - a.count),
  }
}

/**
 * The review queue for one sequence: who would be enrolled, each with a draft line and the facts the first
 * email fills from. `source` narrows to one Deal source. Reads only. Null when the sequence is not this
 * Space's.
 */
export async function loadDealEnrollQueue(spaceId: string, sequenceId: string, source: string | null): Promise<DealQueue | null> {
  try {
    const seq = await readSequence(spaceId, sequenceId)
    if (!seq) return null
    const { passed, skipped, sources } = await screen(spaceId, sequenceId, seq.sequence.key, source)
    const rows: DealQueueRow[] = passed.map(({ f, email }) => {
      const line = openerFromNotes(f.notes)
      const context = enrollContext(f, APP_URL)
      return {
        dealId: f.dealId,
        title: f.title,
        name: dealPersonName(f),
        email,
        source: f.source,
        line,
        context,
        hold: holdReason(seq.sequence.key, line, context, f.event),
        venue: seq.sequence.key === 'venue',
      }
    })
    return { ...seq, callLink: CREATOR_CALL_URL, sources, rows, skipped }
  } catch (err) {
    log.error('crm.deal_enroll.queue_failed', { spaceId, sequenceId, error: briefError(err) })
    return null
  }
}

/** What the person approved for one row: the line as edited, and any first name or event name they fixed. */
export interface DealEnrollApproval {
  dealId: string
  personalLine: string
  firstName?: string | null
  eventName?: string | null
  /** The first email as the person fixed it in the queue (links stay {{claim_link}} / {{call_link}}). */
  subject?: string | null
  body?: string | null
}

/**
 * Enroll the approved rows, and only those. Every Deal is screened again from the database (a row that
 * stopped qualifying since the queue loaded is skipped), each line is cleaned to the rule, a held row stays
 * out, a Deal with no contact gets one (a lead at consent unknown, linked to the Deal), and the enrollments
 * carry personal_line and context. Returns how many were newly enrolled and how many were left out.
 */
export async function enrollApprovedDeals(
  spaceId: string,
  sequenceId: string,
  approvals: readonly DealEnrollApproval[],
): Promise<{ enrolled: number; leftOut: number } | { error: string }> {
  const byDeal = new Map(approvals.filter((a) => a && typeof a.dealId === 'string').map((a) => [a.dealId, a]))
  if (byDeal.size === 0) return { enrolled: 0, leftOut: 0 }
  if (byDeal.size > 200) return { error: 'Enroll up to 200 people at a time.' }
  const seq = await readSequence(spaceId, sequenceId)
  if (!seq) return { error: 'Sequence not found.' }
  if (!seq.sequence.personal) return { error: 'Enroll from Deals runs personal sequences only.' }
  if (!seq.sequence.enabled) return { error: 'Turn the sequence on before enrolling anyone.' }
  if (!seq.firstStep) return { error: 'Add a first step before enrolling anyone.' }

  const { passed } = await screen(spaceId, sequenceId, seq.sequence.key, null, [...byDeal.keys()])
  const recipients: { contactId: string; email: string; personalLine: string; context: Record<string, string> }[] = []
  for (const { f, email } of passed) {
    const approval = byDeal.get(f.dealId)
    if (!approval) continue
    const line = cleanPersonalLine(approval.personalLine)
    const context = enrollContext(f, APP_URL, { firstName: approval.firstName, eventName: approval.eventName })
    if (holdReason(seq.sequence.key, line, context, f.event)) continue
    // LIVE-3052: THE EMAIL CHECK, again on the server, on the first email exactly as it will read (the person's fix
    // when they made one). A row it blocks is left out, never enrolled with a broken greeting or a stray label.
    const first = seq.firstStep
    const edited = { subject: (approval.subject ?? '').trim(), body: (approval.body ?? '').trim() }
    const draft = edited.subject && edited.body
      ? edited
      : dripStepDraft(first, dripMergeValues({ contactName: dealPersonName(f), personalLine: line, context, callLink: CREATOR_CALL_URL }))
    const check = checkDripDraft(draft, { to: email, fullName: dealPersonName(f), orgName: f.title, venue: seq.sequence.key === 'venue', frequencyVoice: seq.frequencyVoice })
    if (check.blocks.length > 0) {
      log.info('crm.deal_enroll.held_by_email_check', { spaceId, dealId: f.dealId, reasons: check.blocks.map((b) => b.rule) })
      continue
    }
    if (edited.subject && edited.body) {
      const keys = dripEditKeys(first.stepOrder)
      context[keys.subject] = edited.subject.slice(0, 200)
      context[keys.body] = edited.body.slice(0, 5000)
    }
    const contactId = f.contactId ?? (await contactFor(spaceId, f, email, seq.sequence.key))
    if (!contactId) continue
    recipients.push({ contactId, email, personalLine: line, context })
  }
  const { enrolled } = await enrollContactsInSequence(spaceId, sequenceId, recipients)
  log.info('crm.deal_enroll.enrolled', { spaceId, sequenceId, approved: byDeal.size, enrolled })
  return { enrolled, leftOut: byDeal.size - enrolled }
}

/** A Deal with no contact: find the Space's contact for the address, else capture one as a lead (consent
 *  unknown, never mailable on capture), then link the Deal to it. Null on any miss. */
async function contactFor(spaceId: string, f: DealEnrollFacts, email: string, key: FounderKey | null): Promise<string | null> {
  try {
    const found = await spaceContactIdByEmail(spaceId, email)
    const contactId =
      found ??
      (
        await captureLead({
          spaceId,
          door: 'event',
          email,
          displayName: dealPersonName(f),
          where: f.event?.title ?? f.title,
          label: key === 'listed_event' ? 'Organizer of an event we listed' : key === 'private_preview' ? 'Organizer we made a private draft for' : 'Founder outreach',
          channel: 'system',
          metadata: { source: f.source ?? 'deal', dealId: f.dealId },
        })
      )?.contactId ??
      null
    if (contactId) {
      await db().from('crm_deals').update({ contact_id: contactId, updated_at: new Date().toISOString() }).eq('id', f.dealId).eq('space_id', spaceId).is('contact_id', null)
    }
    return contactId
  } catch (err) {
    log.warn('crm.deal_enroll.contact_failed', { spaceId, dealId: f.dealId, error: briefError(err) })
    return null
  }
}

/**
 * Vera's one line for a Deal, from its notes, cleaned to the rule. It lands in the row's editable box; a
 * person still reads it and presses Enroll. Null when Vera is off, over budget, rate limited, or wrote
 * nothing usable (the row keeps its line from the notes).
 */
export async function veraDealLine(spaceId: string, dealId: string, actorProfileId: string): Promise<string | null> {
  const FEATURE = 'deal-email' // the same Vera Deal-draft budget as the drawer's first email.
  try {
    const [facts] = await readDealFacts(spaceId, [dealId])
    if (!facts) return null
    if (!(await aiAvailable())) return null
    if (await featureOverBudget(FEATURE, spaceId)) return null
    if (await aiRateLimited(FEATURE, actorProfileId)) return null
    const res = await completeText({
      accounting: { feature: FEATURE, profileId: actorProfileId, spaceId },
      system: withVoice(VERA_LINE_SYSTEM),
      messages: [{ role: 'user', content: veraLinePrompt(facts) }],
      tier: 'haiku',
      maxTokens: 120,
    })
    const line = cleanPersonalLine(res.text.split('\n').find((l) => l.trim()) ?? '')
    return line || null
  } catch {
    return null
  }
}
