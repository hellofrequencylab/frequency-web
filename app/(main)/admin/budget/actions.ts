'use server'

// /admin/budget, the writes (LIVE-3744): the limits, the month's amounts entered by hand, and the dated
// one-off entries. Site Admin and up only. The page also lets a Finance staff role read, so each action
// checks the gate itself: a hidden form is not a gate. Every input is parsed with the zod schemas in
// lib/ops/budget-core.ts before anything is read or written, and every change is written to the admin
// audit log with what it was and what it became.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { logAdminAction } from '@/lib/admin/audit'
import { deleteSpendEntry, saveBudgetSettings, saveMonthAmounts, saveSpendEntry } from '@/lib/ops/budget'
import {
  BUDGET_HREF,
  BUDGET_SETTINGS_KEY,
  CATEGORIES,
  CATEGORY_KEYS,
  budgetSettingsSchema,
  isMonthKey,
  monthAmountsSchema,
  parseDollars,
  settingsFromForm,
  spendEntrySchema,
} from '@/lib/ops/budget-core'
import { z } from 'zod'
import { parseInput } from '@/lib/validation'

// One parse seam (lib/validation parseInput, HYG-101): a bad form comes back as a value, not a throw.
const attempt = <T>(run: () => T): { success: true; data: T } | { success: false; message: string } => {
  try {
    return { success: true, data: run() }
  } catch (e) {
    return { success: false, message: e instanceof Error ? e.message.replace(/^[\w.[\]]+: /, '') : '' }
  }
}


const text = (v: FormDataEntryValue | null): string => (typeof v === 'string' ? v : '')

/** Back to the page, on the month the form was sent from, with what happened. */
function back(formData: FormData, saved: 'yes' | 'no' | 'off' | 'amount' | 'gone', anchor: string): never {
  const month = text(formData.get('view_month'))
  const params = new URLSearchParams({ ...(isMonthKey(month) ? { month } : {}), saved })
  revalidatePath(BUDGET_HREF)
  redirect(`${BUDGET_HREF}?${params.toString()}#${anchor}`)
}

const outcome = (reason: 'off' | 'failed' | 'gone') => (reason === 'failed' ? 'no' : reason)

export async function saveBudgetLimitsAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const limits = Object.fromEntries(CATEGORY_KEYS.map((key) => [key, parseDollars(text(formData.get(`limit_${key}`)))]))
  const parsed = attempt(() => parseInput(budgetSettingsSchema, { limits, agreedLimitCents: parseDollars(text(formData.get('agreed_limit'))) }))
  if (!parsed.success) back(formData, 'amount', 'budget-limits')
  try {
    const { before, after } = await saveBudgetSettings(settingsFromForm(parsed.data), admin.profileId)
    await logAdminAction({ actorId: admin.profileId, action: 'ops.budget.limits', targetType: 'platform_setting', targetId: BUDGET_SETTINGS_KEY, detail: { before, after } })
  } catch {
    back(formData, 'no', 'budget-limits')
  }
  back(formData, 'yes', 'budget-limits')
}

export async function saveMonthAmountsAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  // Only the categories this form showed are sent, so a category it did not show is never cleared.
  const shown = new Set(formData.getAll('category').map(text))
  const parsed = attempt(() => parseInput(monthAmountsSchema, {
    month: text(formData.get('month')),
    amounts: CATEGORIES.filter((c) => shown.has(c.key)).map((c) => ({
      category: c.key,
      cents: parseDollars(text(formData.get(`amount_${c.key}`))),
      note: text(formData.get(`note_${c.key}`)),
    })),
  }))
  if (!parsed.success) back(formData, 'amount', 'budget-enter')
  const result = await saveMonthAmounts(parsed.data, admin.profileId)
  if (!result.ok) back(formData, outcome(result.reason), 'budget-enter')
  await logAdminAction({ actorId: admin.profileId, action: 'ops.budget.month', targetType: 'ops_budget_month', targetId: result.changed.month, detail: result.changed })
  back(formData, 'yes', 'budget-enter')
}

export async function saveSpendEntryAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const parsed = attempt(() => parseInput(spendEntrySchema, {
    id: text(formData.get('id')) || null,
    spentOn: text(formData.get('spent_on')),
    category: text(formData.get('category')),
    vendor: text(formData.get('vendor')),
    cents: parseDollars(text(formData.get('amount'))),
    note: text(formData.get('note')),
  }))
  if (!parsed.success) back(formData, 'amount', 'budget-entries')
  const result = await saveSpendEntry(parsed.data, admin.profileId)
  if (!result.ok) back(formData, outcome(result.reason), 'budget-entries')
  await logAdminAction({ actorId: admin.profileId, action: parsed.data.id ? 'ops.budget.entry.update' : 'ops.budget.entry.add', targetType: 'ops_budget_entry', targetId: result.changed.id, detail: result.changed })
  back(formData, 'yes', 'budget-entries')
}

export async function deleteSpendEntryAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const id = attempt(() => parseInput(z.uuid(), text(formData.get('id'))))
  if (!id.success) back(formData, 'no', 'budget-entries')
  const result = await deleteSpendEntry(id.data)
  if (!result.ok) back(formData, outcome(result.reason), 'budget-entries')
  await logAdminAction({ actorId: admin.profileId, action: 'ops.budget.entry.delete', targetType: 'ops_budget_entry', targetId: result.changed.id, detail: result.changed })
  back(formData, 'yes', 'budget-entries')
}
