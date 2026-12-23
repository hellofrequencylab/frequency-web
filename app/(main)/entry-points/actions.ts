'use server'

// Entry-point mutations (ADR-126, docs/ENTRY-POINTS.md). Any signed-in member. An entry point
// is a qr_codes row owned by the member with template_id set (purpose NULL). It
// reuses the whole QR pipeline; this just writes the template + flyer + destination
// and rewards setting one up. The new qr_codes columns aren't in the generated types
// until regen, so writes go through an untyped admin handle (repo convention).

import { revalidatePath } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getCallerProfile } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { generateSlug } from '@/lib/qr/codes'
import { isPersonalScope } from '@/lib/qr/code-scope'
import { STYLE_PRESETS, DEFAULT_STYLE, parseStyle } from '@/lib/qr/style'
import { recordEngagementEvent } from '@/lib/engagement/events'
import { awardZapsForAction } from '@/lib/zaps'
import { ok, fail, type ActionResult } from '@/lib/action-result'
import { getEntryTemplate, isEntryTemplateId } from '@/lib/entry-points/templates'
import { isValidEntryDestination } from '@/lib/entry-points/destinations'
import { countMyEntryPoints } from '@/lib/entry-points/store'
import { campaignExists } from '@/lib/entry-points/campaigns'
import type { Json } from '@/lib/database.types'

// Reward setting up an entry point for the first few only — enough to encourage
// participation, capped so it can't be farmed (ADR-126; the real payoff is the
// invite_accepted credit when a scan converts).
const CREATE_REWARD_CAP = 5

export interface EntryPointInput {
  templateId: string
  title: string
  /** Site-relative destination path (a /start lead flow, circle/event, or curated page). */
  destination: string
  headline?: string
  subhead?: string
  footer?: string
  /** Optional campaign to file this entry point under (admin builder, Phase 2). */
  campaignId?: string
}

interface CleanEntry {
  title: string
  target_url: string
  template_id: string
  flyer: { headline: string; subhead: string; footer: string }
  style: Json
}

// 🔴 MAKING AN ENTRY POINT IS FREE (LIVE-221). This used to demand the paid Crew tier
// (a paid-entitlement check on the caller's membership tier), which is a wall on a
// member CREATION path: people join
// free, businesses host free, and you pay when you start charging. Sign-in is the whole
// gate now. Do not reintroduce a tier check here — if entry points ever need a limit, it
// is a QUANTITY (a meter), not a locked door.
async function requireMember(): Promise<{ id: string } | string> {
  const me = await getCallerProfile()
  if (!me) return 'Sign in first.'
  return { id: me.id }
}

function clean(input: EntryPointInput): CleanEntry | string {
  const title = input.title.trim().slice(0, 80)
  if (!title) return 'Give your entry point a name.'
  if (!isEntryTemplateId(input.templateId)) return 'Pick a template.'
  if (!isValidEntryDestination(input.destination)) return 'Pick where it should point.'
  const template = getEntryTemplate(input.templateId)
  const slot = (v: string | undefined, fallback: string) =>
    (v && v.trim() ? v.trim().slice(0, 160) : fallback)
  const style = STYLE_PRESETS.find((p) => p.key === template.stylePreset)?.style ?? DEFAULT_STYLE
  return {
    title,
    target_url: input.destination,
    template_id: template.id,
    flyer: {
      headline: slot(input.headline, template.slots.headline),
      subhead: slot(input.subhead, template.slots.subhead),
      footer: slot(input.footer, template.slots.footer),
    },
    style: parseStyle(style) as unknown as Json,
  }
}

export async function createEntryPoint(input: EntryPointInput): Promise<ActionResult<{ id: string }>> {
  const member = await requireMember()
  if (typeof member === 'string') return fail(member)
  const row = clean(input)
  if (typeof row === 'string') return fail(row)

  const db = createAdminClient()

  // Optional campaign (admin builder) — only set it if it really exists.
  const campaignId = input.campaignId && (await campaignExists(input.campaignId)) ? input.campaignId : null

  // Count BEFORE inserting — drives the reward cap + the idempotency key.
  const prior = await countMyEntryPoints(member.id)

  const { data, error } = await db
    .from('qr_codes')
    .insert({
      slug: generateSlug(),
      title: row.title,
      destination_type: 'url',
      target_url: row.target_url,
      owner_profile_id: member.id,
      created_by: member.id,
      template_id: row.template_id,
      flyer: row.flyer,
      style: row.style,
      campaign_id: campaignId,
    })
    .select('id')
    .single()
  if (error || !data) return fail('Could not create the entry point.')

  // Reward setting one up — exactly-once (ledger) and only for the first few.
  if (prior < CREATE_REWARD_CAP) {
    try {
      const { recorded } = await recordEngagementEvent({
        idempotencyKey: `entry_point_created:${member.id}:${prior + 1}`,
        source: 'system',
        eventType: 'entry_point.created',
        actorProfileId: member.id,
        context: { entryPointId: (data as { id: string }).id, templateId: row.template_id },
      })
      if (recorded) await awardZapsForAction(member.id, 'entry_point_created').catch(() => {})
    } catch {
      // reward is a bonus, never blocks creation
    }
  }

  revalidatePath('/codes')
  revalidatePath('/admin/marketing/funnels')
  return ok({ id: (data as { id: string }).id })
}

// A member can manage an entry point they OWN or CREATED — the latter covers codes
// made in the older QR flow that never got an `owner_profile_id`/`template_id`. The
// first edit claims them (sets owner + template), so they become proper entry points. A Space's code is
// never one, whoever made it: it answers to that Space's own role check (lib/qr/code-scope.ts).
async function ownEntryPoint(db: SupabaseClient, id: string, ownerId: string): Promise<boolean> {
  const { data } = await db.from('qr_codes').select('owner_profile_id, created_by, space_id').eq('id', id).maybeSingle()
  const row = data as { owner_profile_id: string | null; created_by: string | null; space_id: string | null } | null
  return !!row && (row.owner_profile_id === ownerId || row.created_by === ownerId) && (await isPersonalScope(row.space_id))
}

export async function updateEntryPoint(id: string, input: EntryPointInput): Promise<ActionResult> {
  const member = await requireMember()
  if (typeof member === 'string') return fail(member)
  const row = clean(input)
  if (typeof row === 'string') return fail(row)

  const db = createAdminClient()
  if (!(await ownEntryPoint(db, id, member.id))) return fail('That isn’t your entry point.')

  const campaignId = input.campaignId && (await campaignExists(input.campaignId)) ? input.campaignId : undefined
  const { error } = await db
    .from('qr_codes')
    .update({
      title: row.title,
      target_url: row.target_url,
      template_id: row.template_id,
      flyer: row.flyer,
      style: row.style,
      // Claim a legacy/ownerless code on first edit, so it's fully owned afterward.
      owner_profile_id: member.id,
      ...(campaignId ? { campaign_id: campaignId } : {}),
    })
    .eq('id', id)
  if (error) return fail('Could not save changes.')

  revalidatePath('/codes')
  revalidatePath('/admin/marketing/funnels')
  return ok()
}

export async function deleteEntryPoint(id: string): Promise<ActionResult> {
  const member = await requireMember()
  if (typeof member === 'string') return fail(member)

  const db = createAdminClient()
  if (!(await ownEntryPoint(db, id, member.id))) return fail('That isn’t your entry point.')

  const { error } = await db.from('qr_codes').delete().eq('id', id)
  if (error) return fail('Could not delete the entry point.')

  revalidatePath('/codes')
  revalidatePath('/admin/marketing/funnels')
  return ok()
}
