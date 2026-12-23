'use server'

// /admin/check-in, the one action (LIVE-3743): save a week's check-in. Site Admin and up, the same gate as
// the page. The form is read and cleaned here; lib/ops/check-in.ts checks every row it names against what
// is stored, freezes the week's headline numbers and writes the audit line.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { saveCheckIn } from '@/lib/ops/check-in'
import { CHECK_IN_HREF, MAX_ACTION_ITEMS, MAX_ITEM_CHARS, MAX_NOTES_CHARS, NEW_ITEM_ROWS, cleanList } from '@/lib/ops/check-in-core'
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
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const optionalId = z.union([z.uuid(), z.literal('')]).transform((v) => v || null)
const optionalDay = z.union([day, z.literal('')]).transform((v) => v || null)
const item = z.object({ body: z.string().max(MAX_ITEM_CHARS * 2), ownerId: optionalId, dueOn: optionalDay })

const schema = z.object({
  week: day,
  notes: z.string().max(MAX_NOTES_CHARS),
  attendeeIds: z.array(z.uuid()).max(50),
  edits: z.array(item.extend({ id: z.uuid(), done: z.boolean() })).max(MAX_ACTION_ITEMS * 2),
  drafts: z.array(item).max(NEW_ITEM_ROWS),
})

export async function saveCheckInAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')

  const ids = formData.getAll('item_id').map(text)
  const bodies = formData.getAll('new_body').map(text)
  const owners = formData.getAll('new_owner').map(text)
  const dues = formData.getAll('new_due').map(text)
  const parsed = attempt(() => parseInput(schema, {
    week: text(formData.get('week')),
    notes: text(formData.get('notes')).trim().slice(0, MAX_NOTES_CHARS),
    attendeeIds: formData.getAll('attendee').map(text),
    edits: ids.map((id) => ({
      id,
      body: text(formData.get(`body_${id}`)),
      ownerId: text(formData.get(`owner_${id}`)),
      dueOn: text(formData.get(`due_${id}`)),
      done: formData.get(`done_${id}`) === 'on',
    })),
    drafts: bodies.map((body, i) => ({ body, ownerId: owners[i] ?? '', dueOn: dues[i] ?? '' })),
  }))
  if (!parsed.success) redirect(`${CHECK_IN_HREF}?saved=no`)

  const result = await saveCheckIn(
    {
      ...parsed.data,
      priorities: cleanList(text(formData.get('priorities'))),
      blockers: cleanList(text(formData.get('blockers'))),
      buildNext: cleanList(text(formData.get('build_next'))),
    },
    admin.profileId,
  )
  revalidatePath(CHECK_IN_HREF)
  redirect(`${CHECK_IN_HREF}?week=${result.weekStart}&saved=${result.ok ? 'yes' : result.reason === 'off' ? 'off' : 'no'}`)
}
