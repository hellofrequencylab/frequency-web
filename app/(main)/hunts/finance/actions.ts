'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { huntSwitchOn } from '@/lib/hunts/flags'
import { approveGiftAsk, proposeGiftAsk, withdrawGiftAsk, type GiftAdminResult } from '@/lib/hunts/gift-admin'
import { revokeOrderLineUnits } from '@/lib/hunts/merch-hooks'
import { setHuntSales } from '@/lib/hunts/pass-gate'
import { approveSponsorAgreement, issueSponsorInvoice, proposeSponsorAgreement, voidSponsorAgreement, type SponsorAdminResult } from '@/lib/hunts/sponsor-admin'
import { stripe } from '@/lib/billing/stripe'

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

/**
 * The sponsor milestone's staff steps (FH-047T): propose, approve, void, and send the invoice. Staff
 * only, and dark until HUNTS_SPONSORS_ENABLED is on, which waits on the legal and finance sign-off
 * (FH-045S). The approver written is the signed-in staff member, never a form field.
 */
async function sponsorStaff(): Promise<string | null> {
  if (!huntSwitchOn('sponsors')) return null
  return (await requireAdmin('admin')).profileId
}

function sponsorDone(out: SponsorAdminResult): never {
  revalidatePath('/hunts/finance')
  redirect(`/hunts/finance?sponsor=${out.ok ? 'saved' : out.reason}`)
}

export async function proposeSponsorAgreementAction(formData: FormData): Promise<void> {
  const staffId = await sponsorStaff()
  if (!staffId) return
  sponsorDone(await proposeSponsorAgreement(staffId, {
    huntId: String(formData.get('huntId') ?? ''),
    sponsorLabel: String(formData.get('sponsorLabel') ?? ''),
    threshold: String(formData.get('threshold') ?? ''),
    capDollars: String(formData.get('capDollars') ?? ''),
    pledgeCents: String(formData.get('pledgeCents') ?? ''),
  }))
}

export async function approveSponsorAgreementAction(formData: FormData): Promise<void> {
  const staffId = await sponsorStaff()
  if (!staffId) return
  sponsorDone(await approveSponsorAgreement(staffId, String(formData.get('agreementId') ?? '')))
}

export async function voidSponsorAgreementAction(formData: FormData): Promise<void> {
  const staffId = await sponsorStaff()
  if (!staffId) return
  sponsorDone(await voidSponsorAgreement(staffId, String(formData.get('agreementId') ?? '')))
}

export async function issueSponsorInvoiceAction(formData: FormData): Promise<void> {
  const staffId = await sponsorStaff()
  if (!staffId) return
  sponsorDone(await issueSponsorInvoice(stripe as never, staffId, {
    agreementId: String(formData.get('agreementId') ?? ''),
    billingEmail: String(formData.get('billingEmail') ?? ''),
  }))
}
