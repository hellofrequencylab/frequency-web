'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { huntSwitchOn } from '@/lib/hunts/flags'
import { approveGiftAsk, proposeGiftAsk, withdrawGiftAsk, type GiftAdminResult } from '@/lib/hunts/gift-admin'
import { revokeOrderLineUnits } from '@/lib/hunts/merch-hooks'
import { setHuntSales } from '@/lib/hunts/pass-gate'

/** The Hunt sales kill switch (FH-036S). Staff only, dark with the rest of Hunt commerce, audited in SQL. */
export async function setHuntSalesAction(formData: FormData): Promise<void> {
  if (!huntSwitchOn('commerce')) return
  const admin = await requireAdmin('admin')
  const open = formData.get('open') === '1'
  const reason = String(formData.get('reason') ?? '')
  const out = await setHuntSales(open, admin.profileId, reason)
  if (!out.ok) throw new Error(out.error)
  revalidatePath('/hunts/finance')
}

/**
 * Record the units of one store order line a partial refund covered (FH-038S). Staff only and dark with the
 * rest of Hunt commerce. Only those units lose their Hunt benefit; the refund itself is the store's.
 */
export async function revokeOrderUnitsAction(formData: FormData): Promise<void> {
  if (!huntSwitchOn('commerce')) return
  await requireAdmin('admin')
  const out = await revokeOrderLineUnits({
    orderId: String(formData.get('orderId') ?? '').trim(),
    lineId: String(formData.get('lineId') ?? '').trim(),
    count: Number(formData.get('count') ?? 0),
    ref: String(formData.get('ref') ?? ''),
  })
  if (!out.ok) throw new Error(out.error)
  revalidatePath('/hunts/finance')
}

/**
 * The gift ask's three staff steps (FH-046T): propose, approve, withdraw. Staff only, and dark until
 * HUNTS_GIFTS_ENABLED is on. The approver written is the signed-in staff member, never a form field.
 */
async function giftStaff(): Promise<string | null> {
  if (!huntSwitchOn('gifts')) return null
  return (await requireAdmin('admin')).profileId
}

function giftDone(out: GiftAdminResult): never {
  revalidatePath('/hunts/finance')
  redirect(`/hunts/finance?gift=${out.ok ? 'saved' : out.reason}`)
}

export async function proposeGiftAskAction(formData: FormData): Promise<void> {
  const staffId = await giftStaff()
  if (!staffId) return
  giftDone(await proposeGiftAsk(staffId, {
    huntId: String(formData.get('huntId') ?? '').trim(),
    beneficiarySlug: String(formData.get('beneficiarySlug') ?? ''),
    headline: String(formData.get('headline') ?? ''),
  }))
}

export async function approveGiftAskAction(formData: FormData): Promise<void> {
  const staffId = await giftStaff()
  if (!staffId) return
  giftDone(await approveGiftAsk(staffId, String(formData.get('askId') ?? '')))
}

export async function withdrawGiftAskAction(formData: FormData): Promise<void> {
  const staffId = await giftStaff()
  if (!staffId) return
  giftDone(await withdrawGiftAsk(staffId, String(formData.get('askId') ?? '')))
}
