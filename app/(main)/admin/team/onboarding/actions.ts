'use server'

// /admin/team/onboarding actions (LIVE-3786, owner 2026-12-14): the Janitor saves one teammate's layers and
// buddy, which enrolls them when they have an account, catches every assigned teammate up, or makes and revokes
// a teammate's onboarding link (LIVE-3787). Admin only.
// Nothing here emails or notifies anyone.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { z } from 'zod'
import { parseInput } from '@/lib/validation'
import { enrollAssigned, mintOnboardingLink, revokeOnboardingLink, saveOnboardingPicks } from '@/lib/team/onboarding/assign-store'

const PATH = '/admin/team/onboarding'
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
// A teammate: a member's profile id, or a teammate with no account yet (their CRM contact id behind the prefix).
const cardId = z.string().regex(new RegExp(`^(contact:)?${UUID}$`, 'i'))
const buddyId = z.union([z.literal(''), z.string().regex(new RegExp(`^${UUID}$`, 'i'))])

export async function saveOnboardingAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(
    z.object({ id: cardId, layers: z.array(z.string().max(40)).max(20), buddy: buddyId }),
    { id: formData.get('id'), layers: formData.getAll('layer'), buddy: formData.get('buddy') ?? '' },
  )
  const result = await saveOnboardingPicks(input.id, input.layers, input.buddy || null, admin.profileId)
  revalidatePath(PATH)
  redirect(`${PATH}?${result === 'saved' ? 'saved' : 'error'}=${encodeURIComponent(input.id)}`)
}

export async function enrollAssignedAction(formData: FormData): Promise<void> {
  await requireAdmin('admin')
  // Only the page's own button runs it: the form names what it is asking for.
  parseInput(z.object({ run: z.literal('catch-up') }), { run: formData.get('run') })
  const added = await enrollAssigned()
  revalidatePath(PATH)
  redirect(`${PATH}?caught=${added}`)
}

/** Make (or replace) one teammate's onboarding link. The Janitor copies it from the page and sends it himself. */
export async function mintOnboardingLinkAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const { id } = parseInput(z.object({ id: cardId }), { id: formData.get('id') })
  const ok = await mintOnboardingLink(id, admin.profileId)
  revalidatePath(PATH)
  redirect(`${PATH}?${ok ? 'linked' : 'error'}=${encodeURIComponent(id)}`)
}

export async function revokeOnboardingLinkAction(formData: FormData): Promise<void> {
  await requireAdmin('admin')
  const { id } = parseInput(z.object({ id: cardId }), { id: formData.get('id') })
  const ok = await revokeOnboardingLink(id)
  revalidatePath(PATH)
  redirect(`${PATH}?${ok ? 'revoked' : 'error'}=${encodeURIComponent(id)}`)
}
