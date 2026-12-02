import 'server-only'

import { createAdminClient } from '@/lib/supabase/admin'
import { veraDealEmail } from '@/lib/ai/deal-email'
import type { DealEmailDraft } from '@/lib/ai/deal-email-core'
import { CREATOR_CALL_PATH } from '@/lib/events/creator-call'
import { claimLinkInNotes, dealTemplateById, fillDealTemplate, templateForDeal, type DealEmailTemplate } from './deal-email-templates'
import { notesHaveSomethingTrue } from './first-touch-check'
import { readLeadPage } from './lead-page'
import { outreachShortLink } from './outreach-short-link'
import { dealEmailSenderName, readDealEmailStart, storeDealDraft } from './deal-email'

// A MESSAGE READY ON EVERY DEAL (owner ask 2026-12-02: "Make sure Vera has analyzed each deal and has a
// message ready to send"; LIVE-2778). Vera reads the deal and its project notes and writes the next note,
// which waits on the deal (crm_deals.vera_draft) until a person opens the project, edits it and presses
// Send. Two writers share one path here: the drawer, when it opens on a deal with no draft or a person asks
// for a rewrite, and the morning run over open deals with none. Words only; nothing here sends.
//
// Every draft is the founder note (LIVE-2980): it starts from the template for the kind of lead, passes the
// first-touch checks and the second read, or is held and never stored. Its links are /q short links (LIVE-3014).
//
// authz-delegated: writeDealDraft and dealFill take a Space the caller's action already gated (manage + crm); the
// morning run is a CRON_SECRET route and reads each deal with its own space_id.

type Loose = {
  from: (t: string) => {
    select: (c: string) => Q
  }
}
type Q = {
  eq: (k: string, v: string) => Q
  is: (k: string, v: null) => Q
  not: (k: string, op: string, v: null) => Q
  order: (k: string, o: { ascending: boolean }) => Q
  limit: (n: number) => Q
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null }>
  then: Promise<{ data: Record<string, unknown>[] | null; error: unknown }>['then']
}
const db = () => createAdminClient() as unknown as Loose
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'
/** The 12-minute launch, where a first note sends them to start hosting (LIVE-2980). */
const LAUNCH_PATH = '/launch-your-business'

type DraftSpace = { name: string; brandName?: string | null; type?: string | null }

/** The founder note for this deal, filled: Frequency's own (root) Space only, else null. A first note has no booking
 *  link; only the follow-up offers a time, and the listed event its claim link. Owner 2026-12-02: "I want the
 *  shortlink Frequency system": every link is a /q short link and the tags ride behind it, never in the words. */
export async function dealFill(space: DraftSpace, senderId: string, t: DealEmailTemplate, name: string | null, notes: string | null) {
  if (space.type !== 'root') return null
  const senderName = await dealEmailSenderName(senderId)
  const tag = `utm_source=deal_email&utm_medium=founder_email&utm_campaign=creator-beta-dec&utm_content=${encodeURIComponent(t.id)}`
  const short = (url: string | null, kind: string) =>
    url ? outreachShortLink(`${url}${url.includes('?') ? '&' : '?'}${tag}`, { title: `Deal email: ${t.id} ${kind}`, sourceTag: 'creator-beta-dec', createdBy: senderId }) : Promise.resolve(null)
  const [callLink, claimLink, startLink] = await Promise.all([
    short(t.firstTouch ? null : `${APP_URL}${CREATOR_CALL_PATH}`, 'walkthrough'),
    short(t.id === 'found_event' ? claimLinkInNotes(notes) : null, 'claim'),
    short(t.firstTouch && t.id !== 'found_event' ? `${APP_URL}${LAUNCH_PATH}` : null, 'start'),
  ])
  return { senderName, callLink, claimLink, startLink, filled: fillDealTemplate(t, { name, senderName, callLink, claimLink, startLink }) }
}

/** Vera writes the next note for one project's deal and keeps it on the deal when it passes. Null when she could not
 *  write; `held` (never stored) when it broke a rule twice or there is nothing true to say. */
export async function writeDealDraft(input: {
  spaceId: string
  planId: string
  senderId: string
  space: DraftSpace
  templateId?: string | null
  batch?: boolean
}): Promise<{ draft: DealEmailDraft } | { held: string } | null> {
  const start = await readDealEmailStart(input.spaceId, input.planId)
  if (!start) return null
  const t = dealTemplateById(input.templateId) ?? templateForDeal(start.facts.source, start.facts.stage, start.facts)
  const f = await dealFill(input.space, input.senderId, t, start.name, start.facts.notes)
  const website = await readLeadPage(start.facts.notes)
  if (t.firstTouch && !website && !notesHaveSomethingTrue(start.facts.notes)) {
    return { held: 'Nothing true to say about them yet. Add a line to the notes (what they run, where you met) and Vera will write it.' }
  }
  const result = await veraDealEmail(
    {
      ...start.facts,
      senderName: f?.senderName ?? (await dealEmailSenderName(input.senderId)),
      spaceName: input.space.brandName ?? input.space.name,
      callLink: f?.callLink ?? null,
      template: f ? { ...f.filled, who: t.who, firstTouch: t.firstTouch } : null,
      website,
    },
    { profileId: input.senderId, spaceId: input.spaceId, batch: input.batch },
    {
      firstTouch: t.firstTouch,
      allowedLinks: [f?.claimLink, f?.callLink, f?.startLink].filter((l): l is string => !!l),
      knownText: `${start.facts.title}\n${start.facts.notes ?? ''}\n${website?.title ?? ''}\n${website?.text ?? ''}`,
      venue: t.id === 'venue',
    },
  )
  if (result && 'draft' in result) await storeDealDraft(input.spaceId, start.dealId, result.draft)
  return result
}

/**
 * The morning run: every open deal on a project without a waiting note gets one, newest deals first, up to
 * `limit`. Signed as the deal's owner, else whoever made it. Never throws; before the column exists it
 * finds nothing. The feature's spend caps bound it, and a deal left over is picked up the next morning.
 */
export async function draftWaitingDeals(opts: { limit: number; exhausted?: () => boolean }): Promise<{ candidates: number; drafted: number; skipped: number }> {
  const out = { candidates: 0, drafted: 0, skipped: 0 }
  try {
    const { data, error } = await db()
      .from('crm_deals')
      .select('id, space_id, owner_id, created_by')
      .eq('status', 'open')
      .is('vera_draft', null)
      .order('created_at', { ascending: false })
      .limit(opts.limit)
    if (error || !data) return out
    out.candidates = data.length
    const spaces = new Map<string, { name: string; brandName: string | null; type: string | null } | null>()
    const one = async (deal: Record<string, unknown>) => {
      const spaceId = str(deal.space_id)
      const senderId = str(deal.owner_id) ?? str(deal.created_by)
      const { data: plan } = spaceId
        ? await db().from('space_plans').select('id').eq('space_id', spaceId).eq('deal_id', String(deal.id)).limit(1).maybeSingle()
        : { data: null }
      if (!spaceId || !senderId || !plan) return false
      if (!spaces.has(spaceId)) {
        const { data: s } = await db().from('spaces').select('name, brand_name, type').eq('id', spaceId).maybeSingle()
        spaces.set(spaceId, s ? { name: String(s.name ?? ''), brandName: str(s.brand_name), type: str(s.type) } : null)
      }
      const space = spaces.get(spaceId)
      if (!space) return false
      // A held note is never stored, so the deal comes back next morning with whatever the notes say by then.
      const r = await writeDealDraft({ spaceId, planId: String(plan.id), senderId, space, batch: true })
      return Boolean(r && 'draft' in r)
    }
    // Four at a time: each is one Sonnet call, and the run shares its clock with the owner brief.
    for (let i = 0; i < data.length; i += 4) {
      if (opts.exhausted?.()) break
      const done = await Promise.all(data.slice(i, i + 4).map((d) => one(d).catch(() => false)))
      for (const ok of done) {
        if (ok) out.drafted++
        else out.skipped++
      }
    }
  } catch {
    /* a morning without drafts; the drawer still drafts on open */
  }
  return out
}
