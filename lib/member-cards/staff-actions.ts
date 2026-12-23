'use server'

// STAFF CARD LINKS (CARD-STAFF-LINK). The CyberUnicorn console's "Card links" box: platform staff set
// where any member's tap card opens, to a page on the site or any https link. Same normalizer the
// member's own editor uses (./face.ts), so a staff-set link is held to the same rules. The write is a
// card_faces write by profile_id behind consoleStaffGate; it changes only mode and link_url and leaves
// the member's other face settings (fields shown, pause) as they were.
//
// REPLACING A LOST CARD lives here too. Staff write the new card with the console as usual, then name the
// lost card and the new one: replace_member_card (migration 20270402060000) switches the lost card off
// for good and moves the new one into its slot, in one database step. The gate is consoleStaffGate on
// every call, so a member session, or a staffer whose role was removed after the page loaded, changes
// nothing. A member never replaces their own card: they switch a lost card off and ask staff.

import { revalidatePath } from 'next/cache'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { createAdminClient } from '@/lib/supabase/admin'
import { consoleStaffGate, consoleStaffRefusal } from '@/lib/devices/store'
import { normalizeHandle } from '@/lib/devices/credentials'
import { logAdminAction } from '@/lib/admin/audit'
import { formatCardNumber, normalizeCardLink, readFace } from './face'
import { saveFaceRow } from './save-face-row'

export interface StaffCardLink {
  name: string
  handle: string
  mode: 'page' | 'card' | 'link'
  linkUrl: string | null
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = (): any => createAdminClient()

async function findMember(rawHandle: unknown): Promise<{ id: string; name: string; handle: string } | null> {
  const handle = normalizeHandle(typeof rawHandle === 'string' ? rawHandle : '')
  if (!handle) return null
  const { data } = await db().from('profiles').select('id, display_name, handle').eq('handle', handle).maybeSingle()
  return data ? { id: data.id as string, name: (data.display_name as string | null) ?? handle, handle } : null
}

/** What a member's card opens right now. Staff only. */
export async function readMemberCardLink(handle: unknown): Promise<ActionResult<StaffCardLink>> {
  if (!(await consoleStaffGate())) return fail(await consoleStaffRefusal('change card links'))
  const m = await findMember(handle)
  if (!m) return fail('No member with that handle.')
  const { data } = await db().from('card_faces').select('mode, link_url').eq('profile_id', m.id).maybeSingle()
  const face = readFace(data)
  return ok({ name: m.name, handle: m.handle, mode: face.mode, linkUrl: face.linkUrl })
}

/** Point a member's card at `url` (a site page or any https link). An empty url puts it back to "Open my page". */
export async function setMemberCardLink(handle: unknown, url: unknown): Promise<ActionResult<StaffCardLink>> {
  if (!(await consoleStaffGate())) return fail(await consoleStaffRefusal('change card links'))
  const m = await findMember(handle)
  if (!m) return fail('No member with that handle.')
  const typed = typeof url === 'string' ? url.trim() : ''
  const link = typed ? normalizeCardLink(typed) : null
  if (typed && !link) return fail('That link does not work. Use a full https:// address.')
  const row = { profile_id: m.id, mode: link ? 'link' : 'page', link_url: link, updated_at: new Date().toISOString() }
  if (!(await saveFaceRow(() => db().from('card_faces'), 'profile_id', m.id, row))) return fail('Could not save that link.')
  revalidatePath('/crew/card')
  revalidatePath('/apps/membership-card')
  return ok({ name: m.name, handle: m.handle, mode: link ? 'link' : 'page', linkUrl: link })
}

// ── Replacing a lost card ────────────────────────────────────────────────────────────────────────

/** One of a member's cards, as the console's "Replace a lost card" box lists it. */
export interface StaffCardRow {
  id: string
  /** "No. 0042", or "Card" for one written before numbering. */
  label: string
  /** "Member card", or the Space it belongs to. Two cards can swap only inside one scope. */
  scope: string
  on: boolean
  /** The chip was written and locked to this card. Only a written card can replace one. */
  written: boolean
  replaced: boolean
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Every card a member holds, personal and Space, newest first. Staff only. */
export async function readMemberCardsForStaff(handle: unknown): Promise<ActionResult<{ name: string; handle: string; cards: StaffCardRow[] }>> {
  if (!(await consoleStaffGate())) return fail(await consoleStaffRefusal('replace cards'))
  const m = await findMember(handle)
  if (!m) return fail('No member with that handle.')
  const { data, error } = await db()
    .from('member_cards')
    .select('id, card_number, space_id, active, uid_hash, replaced_by, created_at')
    .eq('profile_id', m.id)
    .order('created_at', { ascending: false })
    .limit(40)
  if (error) return fail('Could not load their cards. Replacing cards may not be switched on for this site yet.')
  type Row = { id: string; card_number: number | null; space_id: string | null; active: boolean; uid_hash: string | null; replaced_by: string | null }
  const rows = (data ?? []) as Row[]
  const spaceIds = [...new Set(rows.map((r) => r.space_id).filter((v): v is string => !!v))]
  const names = new Map<string, string>()
  if (spaceIds.length) {
    const { data: spaces } = await db().from('spaces').select('id, name, brand_name').in('id', spaceIds)
    for (const s of (spaces ?? []) as { id: string; name: string; brand_name: string | null }[]) names.set(s.id, s.brand_name ?? s.name)
  }
  return ok({
    name: m.name,
    handle: m.handle,
    cards: rows.map((r) => ({
      id: r.id,
      label: formatCardNumber(r.card_number) ?? 'Card',
      scope: r.space_id ? (names.get(r.space_id) ?? 'A Space') : 'Member card',
      on: !!r.active,
      written: !!r.uid_hash,
      replaced: !!r.replaced_by,
    })),
  })
}

const REPLACE_REFUSAL: Record<string, string> = {
  same_card: 'Pick two different cards.',
  not_found: 'Could not find those cards. Search for the member again.',
  already_replaced: 'That lost card was already replaced by a different card. Search for the member again to see it.',
  mismatch: 'Those two cards do not match. Replace a member card with a member card, or a Space card with one for the same Space.',
  new_not_written: 'Write the new card with the CyberUnicorn first, then replace the lost one.',
  new_not_live: 'The new card is switched off. Pick a card that is on.',
  new_in_use: 'That new card already replaced another card. Write a fresh one.',
}

/**
 * The new card takes the lost card's place: the lost one is switched off for good, the new one holds
 * its slot. Staff only, checked on this call. Safe to press twice or from two consoles: the same pair
 * answers the same success, and a second, different replacement for the same lost card is refused.
 */
export async function replaceMemberCard(handle: unknown, lostCardId: unknown, newCardId: unknown): Promise<ActionResult<{ name: string }>> {
  const gate = await consoleStaffGate()
  if (!gate) return fail(await consoleStaffRefusal('replace cards'))
  const m = await findMember(handle)
  if (!m) return fail('No member with that handle.')
  if (typeof lostCardId !== 'string' || typeof newCardId !== 'string' || !UUID.test(lostCardId) || !UUID.test(newCardId)) {
    return fail(REPLACE_REFUSAL.not_found!)
  }
  if (lostCardId === newCardId) return fail(REPLACE_REFUSAL.same_card!)
  // Both cards must be this member's: the pair staff picked on screen is the pair that changes.
  const { data: held } = await db().from('member_cards').select('id').eq('profile_id', m.id).in('id', [lostCardId, newCardId])
  if (((held as unknown[] | null) ?? []).length !== 2) return fail(REPLACE_REFUSAL.not_found!)
  const { data: outcome, error } = await db().rpc('replace_member_card', { p_old: lostCardId, p_new: newCardId })
  if (error) return fail('Could not replace that card. Try again.')
  if (outcome !== 'ok') return fail(REPLACE_REFUSAL[String(outcome)] ?? 'Could not replace that card. Try again.')
  await logAdminAction({
    actorId: gate.callerId,
    action: 'member_card.replaced',
    targetType: 'member_card',
    targetId: lostCardId,
    detail: { profile_id: m.id, handle: m.handle, replaced_by: newCardId },
  })
  revalidatePath('/crew/card')
  revalidatePath('/apps/membership-card')
  return ok({ name: m.name })
}
