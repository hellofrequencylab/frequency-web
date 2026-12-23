'use server'

// /admin/vendors, the writes (LIVE-3746): add or change a vendor, archive or restore one, mark one
// reviewed, and add the picked rows of the usual list. Site Admin and up, the same gate as the page, and
// each action checks it again: a hidden form is not a gate. Every input goes through parseInput before anything
// is read or written, and every change is written to the admin audit log.
//
// NO SECRET IS STORED. The form schema (lib/ops/vendors-core.ts) refuses text that looks like a password,
// a token or a key, and the page then says so instead of saving it. The refused text is never logged.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { logAdminAction } from '@/lib/admin/audit'
import { parseDollars } from '@/lib/ops/budget-core'
import { addUsualVendors, markVendorReviewed, saveVendor, setVendorArchived } from '@/lib/ops/vendors'
import { MAX_ACCESS, NO_SECRETS, USUAL_VENDORS, VENDORS_HREF, vendorFormSchema, type VendorInput } from '@/lib/ops/vendors-core'
import { z } from 'zod'
import { parseInput, uuid } from '@/lib/validation'

const text = (v: FormDataEntryValue | null): string => (typeof v === 'string' ? v : '')

type Saved = 'yes' | 'added' | 'archived' | 'restored' | 'reviewed' | 'check' | 'secret' | 'taken' | 'off' | 'gone' | 'no'

function back(saved: Saved, opts: { edit?: string | null; anchor?: string } = {}): never {
  revalidatePath(VENDORS_HREF)
  const params = new URLSearchParams({ saved, ...(opts.edit ? { edit: opts.edit } : {}) })
  redirect(`${VENDORS_HREF}?${params.toString()}#${opts.anchor ?? 'vendors-list'}`)
}

const outcome = (reason: 'off' | 'failed' | 'gone' | 'taken'): Saved => (reason === 'failed' ? 'no' : reason)

export async function saveVendorAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const id = text(formData.get('id')) || null
  const day = text(formData.get('billing_day')).trim()
  let input: VendorInput
  try {
    input = parseInput(vendorFormSchema, {
      id,
      name: text(formData.get('name')),
      purpose: text(formData.get('purpose')),
      category: text(formData.get('category')),
      ownerId: text(formData.get('owner')),
      access: Array.from({ length: MAX_ACCESS }, (_, i) => ({
        profileId: text(formData.get(`access_person_${i}`)),
        name: text(formData.get(`access_name_${i}`)),
        level: text(formData.get(`access_level_${i}`)) || 'member',
      })),
      loginMethod: text(formData.get('login_method')),
      monthlyCostCents: parseDollars(text(formData.get('monthly_cost'))),
      billingDay: day === '' ? null : Number(day),
      renewsOn: text(formData.get('renews_on')),
      plan: text(formData.get('plan')),
      accountRef: text(formData.get('account_ref')),
      status: text(formData.get('status')),
      notes: text(formData.get('notes')),
      dashboardUrl: text(formData.get('dashboard_url')),
      lastReviewedOn: text(formData.get('last_reviewed_on')),
    })
  } catch (err) {
    const secret = err instanceof Error && err.message.includes(NO_SECRETS)
    back(secret ? 'secret' : 'check', { edit: id, anchor: id ? 'vendor-edit' : 'vendor-add' })
  }
  const result = await saveVendor(input, admin.profileId)
  if (!result.ok) back(outcome(result.reason), { edit: id, anchor: id ? 'vendor-edit' : 'vendor-add' })
  await logAdminAction({ actorId: admin.profileId, action: id ? 'ops.vendor.update' : 'ops.vendor.add', targetType: 'ops_vendor', targetId: result.changed.id, detail: result.changed })
  back('yes')
}

export async function archiveVendorAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  let id: string
  try {
    id = parseInput(uuid, text(formData.get('id')))
  } catch {
    back('no')
  }
  const restore = formData.get('restore') === '1'
  const result = await setVendorArchived(id, !restore, admin.profileId)
  if (!result.ok) back(outcome(result.reason))
  await logAdminAction({ actorId: admin.profileId, action: restore ? 'ops.vendor.restore' : 'ops.vendor.archive', targetType: 'ops_vendor', targetId: id, detail: result.changed })
  back(restore ? 'restored' : 'archived')
}

export async function reviewVendorAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  let id: string
  try {
    id = parseInput(uuid, text(formData.get('id')))
  } catch {
    back('no')
  }
  const result = await markVendorReviewed(id, admin.profileId)
  if (!result.ok) back(outcome(result.reason))
  await logAdminAction({ actorId: admin.profileId, action: 'ops.vendor.review', targetType: 'ops_vendor', targetId: id, detail: result.changed })
  back('reviewed')
}

/** Add the ticked rows of the usual list. Nothing is added until a person presses the button. */
export async function addUsualVendorsAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  let picked: string[]
  try {
    picked = parseInput(z.array(z.string().refine((name) => USUAL_VENDORS.some((u) => u.name === name))).min(1).max(USUAL_VENDORS.length), formData.getAll('usual').map(text))
  } catch {
    back('check', { anchor: 'vendors-usual' })
  }
  const result = await addUsualVendors(picked, admin.profileId)
  if (!result.ok) back(outcome(result.reason), { anchor: 'vendors-usual' })
  await logAdminAction({ actorId: admin.profileId, action: 'ops.vendor.add_usual', targetType: 'ops_vendor', targetId: null, detail: result.changed })
  back('added')
}
