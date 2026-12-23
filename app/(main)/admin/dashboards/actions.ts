'use server'

// /admin/dashboards actions (LIVE-3730): make, rename and delete a dashboard, pick and order its cards, and
// set who lands on which (the default, each staff role, pinned people). Admin only. Every action reads the
// whole set, changes it, and saves it whole; every key is checked against the set before it is written.

import { slugify } from '@/lib/utils'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { createClient } from '@/lib/supabase/server'
import { STAFF_ROLES } from '@/lib/core/staff-roles'
import { DASHBOARD_CARDS, cardDef } from '@/lib/dashboards/cards'
import type { DashboardSet } from '@/lib/dashboards/config'
import { readDashboardSet, writeDashboardSet } from '@/lib/dashboards/store'
import { z } from 'zod'
import { parseInput } from '@/lib/validation'

const PATH = '/admin/dashboards'
const key = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/)
const name = z.string().trim().min(1).max(60)
const description = z.string().trim().max(240)

/** A copy to change: the stored set may be the shared built-in default, which must never be edited in place. */
async function draft(): Promise<DashboardSet> {
  return structuredClone(await readDashboardSet())
}

async function save(set: DashboardSet, by: string): Promise<void> {
  await writeDashboardSet(set, by)
  revalidatePath(PATH)
  revalidatePath('/admin/today')
}

function slug(text: string): string {
  return slugify(text).slice(0, 36).replace(/-+$/, '')
}

export async function createDashboardAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(z.object({ name, description }), { name: formData.get('name'), description: formData.get('description') ?? '' })
  const set = await draft()
  const base = slug(input.name) || 'dashboard'
  let k = base
  for (let n = 2; set.dashboards.some((d) => d.key === k); n++) k = `${base}-${n}`
  set.dashboards.push({ key: k, name: input.name, description: input.description, cards: [] })
  await save(set, admin.profileId)
}

export async function updateDashboardAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(z.object({ key, name, description }), {
    key: formData.get('key'), name: formData.get('name'), description: formData.get('description') ?? '',
  })
  const set = await draft()
  const d = set.dashboards.find((x) => x.key === input.key)
  if (!d) return
  d.name = input.name
  d.description = input.description
  await save(set, admin.profileId)
}

export async function deleteDashboardAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(z.object({ key }), { key: formData.get('key') })
  const set = await draft()
  // The default cannot go: it is what everyone without a role or a pin sees.
  if (input.key === set.defaultKey || !set.dashboards.some((d) => d.key === input.key)) return
  set.dashboards = set.dashboards.filter((d) => d.key !== input.key)
  for (const role of STAFF_ROLES) if (set.byRole[role] === input.key) delete set.byRole[role]
  for (const [id, k] of Object.entries(set.byPerson)) if (k === input.key) delete set.byPerson[id]
  await save(set, admin.profileId)
}

/** Which cards a dashboard holds. Cards it already had keep their place; new ones go to the end. */
export async function setCardsAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(z.object({ key, cards: z.array(z.string().max(60)).max(100) }), { key: formData.get('key'), cards: formData.getAll('card') })
  const set = await draft()
  const d = set.dashboards.find((x) => x.key === input.key)
  if (!d) return
  const picked = new Set(input.cards.filter((c) => !!cardDef(c)))
  const kept = d.cards.filter((c) => picked.has(c))
  const added = DASHBOARD_CARDS.map((c) => c.key).filter((c) => picked.has(c) && !kept.includes(c))
  d.cards = [...kept, ...added]
  await save(set, admin.profileId)
}

export async function moveCardAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(z.object({ key, card: z.string().max(60), dir: z.enum(['up', 'down']) }), {
    key: formData.get('key'), card: formData.get('card'), dir: formData.get('dir'),
  })
  const set = await draft()
  const d = set.dashboards.find((x) => x.key === input.key)
  if (!d) return
  const from = d.cards.indexOf(input.card)
  const to = input.dir === 'up' ? from - 1 : from + 1
  if (from < 0 || to < 0 || to >= d.cards.length) return
  ;[d.cards[from], d.cards[to]] = [d.cards[to], d.cards[from]]
  await save(set, admin.profileId)
}

/** The default dashboard and each staff role's. An empty role value means that role lands on the default. */
export async function setAssignmentsAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(z.object({ defaultKey: key, roles: z.record(z.string(), z.union([key, z.literal('')])) }), {
    defaultKey: formData.get('defaultKey'),
    roles: Object.fromEntries(STAFF_ROLES.map((r) => [r, String(formData.get(`role_${r}`) ?? '')])),
  })
  const set = await draft()
  const has = (k: string) => set.dashboards.some((d) => d.key === k)
  if (!has(input.defaultKey)) return
  set.defaultKey = input.defaultKey
  set.byRole = {}
  for (const role of STAFF_ROLES) {
    const k = input.roles[role]
    if (k && has(k)) set.byRole[role] = k
  }
  await save(set, admin.profileId)
}

export async function pinPersonAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(z.object({ handle: z.string().trim().min(1).max(60), key }), { handle: formData.get('handle'), key: formData.get('key') })
  const set = await draft()
  if (!set.dashboards.some((d) => d.key === input.key)) return
  const handle = input.handle.replace(/^@/, '').toLowerCase()
  // Profiles are readable to a signed-in admin through their own session; no service role needed here.
  const supabase = await createClient()
  const { data } = await supabase.from('profiles').select('id').eq('handle', handle).maybeSingle()
  if (!data?.id) redirect(`${PATH}?missing=${encodeURIComponent(handle)}`)
  set.byPerson[data.id] = input.key
  await save(set, admin.profileId)
  redirect(PATH)
}

export async function unpinPersonAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(z.object({ id: z.string().uuid() }), { id: formData.get('id') })
  const set = await draft()
  if (!(input.id in set.byPerson)) return
  delete set.byPerson[input.id]
  await save(set, admin.profileId)
}
