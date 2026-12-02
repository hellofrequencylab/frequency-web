import 'server-only'

import { createAdminClient } from '@/lib/supabase/admin'
import { veraDealEmail } from '@/lib/ai/deal-email'
import type { DealEmailDraft } from '@/lib/ai/deal-email-core'
import { CREATOR_CALL_URL } from '@/lib/events/creator-call'
import { dealEmailSenderName, readDealEmailStart, storeDealDraft } from './deal-email'

// A MESSAGE READY ON EVERY DEAL (owner ask 2026-12-02: "Make sure Vera has analyzed each deal and has a
// message ready to send"; LIVE-2778). Vera reads the deal and its project notes and writes the next note,
// which waits on the deal (crm_deals.vera_draft) until a person opens the project, edits it and presses
// Send. Two writers share one path here: the drawer, when it opens on a deal with no draft or a person asks
// for a rewrite, and the morning run over open deals with none. Words only; nothing here sends.
//
// authz-delegated: writeDealDraft takes a Space id the caller's action already gated (manage + crm); the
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

/** Vera writes the next note for one project's deal and keeps it on the deal. Null when she could not. */
export async function writeDealDraft(input: {
  spaceId: string
  planId: string
  senderId: string
  space: { name: string; brandName?: string | null; type?: string | null }
  batch?: boolean
}): Promise<DealEmailDraft | null> {
  const start = await readDealEmailStart(input.spaceId, input.planId)
  if (!start) return null
  const draft = await veraDealEmail(
    {
      ...start.facts,
      senderName: await dealEmailSenderName(input.senderId),
      spaceName: input.space.brandName ?? input.space.name,
      // The 15-minute call link is Frequency's own (the root Space); another Space asks for a time instead.
      callLink: input.space.type === 'root' ? CREATOR_CALL_URL : null,
    },
    { profileId: input.senderId, spaceId: input.spaceId, batch: input.batch },
  )
  if (draft) await storeDealDraft(input.spaceId, start.dealId, draft)
  return draft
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
      return space ? Boolean(await writeDealDraft({ spaceId, planId: String(plan.id), senderId, space, batch: true })) : false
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
