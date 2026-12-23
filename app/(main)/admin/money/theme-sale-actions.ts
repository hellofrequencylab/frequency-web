'use server'

// /admin/money, Own This Theme! refunds (LIVE-4231). Site Admin and up only: the Money page also lets a Finance staff role
// read, so this action checks the gate itself. The 14-day rule is checked again in lib/theme/exclusive-refund.ts.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { logAdminAction } from '@/lib/admin/audit'
import { refundThemeExclusiveSale } from '@/lib/theme/exclusive-refund'
import { z } from 'zod'
import { parseInput } from '@/lib/validation'

const schema = z.object({ id: z.string().uuid(), note: z.string().max(500), confirm: z.literal('yes') })

export async function refundThemeSaleAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const text = (k: string) => (typeof formData.get(k) === 'string' ? (formData.get(k) as string) : '')
  let input: z.infer<typeof schema>
  try {
    input = parseInput(schema, { id: text('id'), note: text('note'), confirm: text('confirm') })
  } catch {
    redirect('/admin/money?theme_refund=confirm#theme-sales')
  }
  const code = await refundThemeExclusiveSale(input.id, input.note)
  if (code === 'done') await logAdminAction({ actorId: admin.profileId, action: 'theme_exclusive.refund', targetType: 'theme_exclusive', targetId: input.id, detail: { note: input.note } })
  revalidatePath('/admin/money')
  redirect(`/admin/money?theme_refund=${code}#theme-sales`)
}
