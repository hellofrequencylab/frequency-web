'use server'

// The one write on the Get paid page (LIVE-2472, ADR-1978 item 6): whether guests cover card
// processing on shop orders, memberships and gifts. Owner / admin only, the same authority that
// turns a Space's money functions on and off (manage/modules/actions.ts). The value lives in
// spaces.preferences under GUEST_CARD_FEE_PREF and is written key-scoped, so no other preference
// the page did not touch can be turned back.

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug, patchSpacePreferences } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { GUEST_CARD_FEE_PREF } from '@/lib/billing/guest-card-fee'

export async function saveGuestCoversCardFee(slug: string, formData: FormData): Promise<void> {
  const caller = await getCallerProfile()
  const space = await getVisibleSpaceBySlug(slug, caller?.id ?? null)
  if (!space) return
  // FAIL-CLOSED: an editor or a staff previewer changes nothing.
  const caps = await getSpaceCapabilities(space, caller?.id ?? null)
  if (!caps.canManageMembers) return
  // Ticked stores true; unticked removes the key, which is the default (off).
  const on = formData.get('guestCoversCardFee') === 'on'
  const saved = await patchSpacePreferences(space.id, { [GUEST_CARD_FEE_PREF]: on ? true : null })
  if (!saved) throw new Error('Could not save. Try again.')
  revalidatePath(`/spaces/${slug}/settings/payments`)
}
