'use server'

// A member restyling their own code. qr_codes is service-role only, so this gates
// on ownership before writing the (sanitized) style.

import { revalidatePath } from 'next/cache'
import { getMyProfileId, getCallerProfile } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { parseStyle, type QrStyle } from '@/lib/qr/style'
import { generateSlug } from '@/lib/qr/codes'
import { createCodesWithinCap } from '@/lib/qr/code-quota'
import { isPersonalScope } from '@/lib/qr/code-scope'
import { MARKETING_CODE_LIMIT, isValidMarketingPath } from '@/lib/qr/marketing'
import { parseVcard, type VcardConfig } from '@/lib/vcard'
import { ok, fail, type ActionResult } from '@/lib/action-result'
import type { Json } from '@/lib/database.types'

/** Save a member's contact-card (vCard) config — what their profile code shares. */
export async function updateMyVcard(config: VcardConfig): Promise<ActionResult> {
  const me = await getMyProfileId()
  if (!me) return fail('Sign in first.')

  const db = createAdminClient()
  const { error } = await db
    .from('profiles')
    .update({ vcard: parseVcard(config) as unknown as Json })
    .eq('id', me)
  if (error) return fail('Could not save your contact card.')

  revalidatePath('/codes')
  return ok()
}

export interface MarketingInput {
  title: string
  /** Root-relative circle/event path the code points at. */
  path: string
  style: QrStyle
}

/** Signed-in caller id, or an error message.
 *
 *  🔴 MARKETING CODES ARE FREE (LIVE-221). This used to demand the paid Crew tier
 *  (a paid-entitlement check on the caller's membership tier), a wall on a member
 *  creation path. People join free
 *  and businesses host free; the only limit left is a QUANTITY every member shares
 *  (MARKETING_CODE_LIMIT, enforced in createMarketingCode), not a locked door. */
async function requireMember(): Promise<{ id: string } | string> {
  const me = await getCallerProfile()
  if (!me) return 'Sign in first.'
  return { id: me.id }
}

function cleanMarketing(input: MarketingInput): { title: string; target_url: string; style: Json } | string {
  const title = input.title.trim()
  if (!title) return 'Give your code a name.'
  if (!isValidMarketingPath(input.path)) return 'Pick a circle or event to point at.'
  return { title, target_url: input.path, style: parseStyle(input.style) as unknown as Json }
}

export async function updateMyCodeStyle(codeId: string, style: QrStyle): Promise<ActionResult> {
  const me = await getMyProfileId()
  if (!me) return fail('Sign in first.')

  const db = createAdminClient()
  const { data: code } = await db
    .from('qr_codes')
    .select('owner_profile_id, space_id')
    .eq('id', codeId)
    .maybeSingle()
  if (!code || code.owner_profile_id !== me || !(await isPersonalScope(code.space_id))) return fail('That isn’t your code.')

  const { error } = await db
    .from('qr_codes')
    .update({ style: parseStyle(style) as unknown as Json })
    .eq('id', codeId)
  if (error) return fail('Could not save your design.')

  revalidatePath('/codes')
  revalidatePath('/apps/membership-card')
  return ok()
}

// ── Marketing codes (≤3 per member, point at a circle/event) ──────────────────

export async function createMarketingCode(input: MarketingInput): Promise<ActionResult<{ id: string }>> {
  const member = await requireMember()
  if (typeof member === 'string') return fail(member)
  const row = cleanMarketing(input)
  if (typeof row === 'string') return fail(row)

  // SCAN-775: count the SAME personal scope /codes lists (root Space or legacy null space_id), so a
  // member's plain Space codes (lib/qr/space-codes.ts also stamps owner_profile_id with purpose null)
  // no longer eat the personal quota and the member is never told to delete a code they cannot see.
  // This read only answers a full quota early. The writer below counts the same scope again under a lock
  // and decides, so two tabs cannot both take the last place (lib/qr/code-quota.ts).
  const db = createAdminClient()
  const rootId = await loadRootSpaceId()
  let countQuery = db
    .from('qr_codes')
    .select('id', { count: 'exact', head: true })
    .eq('owner_profile_id', member.id)
    .is('purpose', null)
  countQuery = rootId ? countQuery.or(`space_id.is.null,space_id.eq.${rootId}`) : countQuery.is('space_id', null)
  const { count } = await countQuery
  const full = `You can have up to ${MARKETING_CODE_LIMIT} marketing codes. Delete one to add another.`
  if ((count ?? 0) >= MARKETING_CODE_LIMIT) return fail(full)

  for (let attempt = 0; attempt < 5; attempt++) {
    const result = await createCodesWithinCap({
      spaceId: null,
      ownerId: member.id,
      cap: MARKETING_CODE_LIMIT,
      codes: [{ slug: generateSlug(), title: row.title, target_url: row.target_url, style: row.style }],
    })
    if (result.status === 'over_cap') return fail(full)
    if (result.status === 'slug_taken') continue
    if (result.status === 'failed') break
    revalidatePath('/codes')
    return ok({ id: result.ids[0]! })
  }
  return fail('Could not create the code.')
}

export async function updateMarketingCode(id: string, input: MarketingInput): Promise<ActionResult> {
  const member = await requireMember()
  if (typeof member === 'string') return fail(member)
  const row = cleanMarketing(input)
  if (typeof row === 'string') return fail(row)

  const db = createAdminClient()
  // Ownership + that it really is one of this member's marketing codes (purpose null, and not a Space's
  // code they once made: that one answers to the Space's own role check, lib/qr/code-scope.ts).
  const { data: code } = await db
    .from('qr_codes')
    .select('owner_profile_id, purpose, space_id')
    .eq('id', id)
    .maybeSingle()
  if (!code || code.owner_profile_id !== member.id || code.purpose !== null || !(await isPersonalScope(code.space_id))) {
    return fail('That isn’t your code.')
  }

  const { error } = await db
    .from('qr_codes')
    .update({ title: row.title, target_url: row.target_url, style: row.style })
    .eq('id', id)
  if (error) return fail('Could not save changes.')

  revalidatePath('/codes')
  return ok()
}

export async function deleteMarketingCode(id: string): Promise<ActionResult> {
  const member = await requireMember()
  if (typeof member === 'string') return fail(member)

  const db = createAdminClient()
  const { data: code } = await db
    .from('qr_codes')
    .select('owner_profile_id, purpose, space_id')
    .eq('id', id)
    .maybeSingle()
  if (!code || code.owner_profile_id !== member.id || code.purpose !== null || !(await isPersonalScope(code.space_id))) {
    return fail('That isn’t your code.')
  }

  const { error } = await db.from('qr_codes').delete().eq('id', id)
  if (error) return fail('Could not delete the code.')

  revalidatePath('/codes')
  return ok()
}
