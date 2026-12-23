// Program Library data (owner 2026-12-09): the back end of every Program in one place.
//
// A Program is a `topical_channels` row with a blueprint (`template_id`, ADR-864). The Library reads, per
// Program: who runs it, its Chapters, its kit (lib/programs/kit.ts merged with `program_kit_items`) and
// its to-do list (the Space Plan linked by `topical_channels.space_plan_id` and that Plan's `crm_tasks`).
//
// Server-only (service-role client). AUTHZ IS THE CALLER'S JOB: the admin pages and actions run
// requireAdmin / authorizeAction before calling anything here.

import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { HOUSE_SPACE_SLUG } from '@/lib/courses/tracks'
import { KIT_SLOT_KEYS, KIT_SLOTS, PROGRAM_TODO_TEMPLATE, kitProgress, type KitItemRow } from './kit'
import { OPEN_TASK_STATUSES } from '@/lib/crm/tasks-core'

// Untyped admin handle: program_kit_items is new and not in the generated types (ADR-246).
function db(): SupabaseClient {
  return createAdminClient()
}

interface LibraryProgramSummary {
  id: string
  name: string
  slug: string
  isActive: boolean
  runBy: { kind: 'frequency' } | { kind: 'space'; name: string; slug: string }
  chapters: number
  kit: { ready: number; written: number; total: number }
  openTodos: number | null
}

interface LibraryProgramDetail extends Omit<LibraryProgramSummary, 'kit' | 'chapters' | 'openTodos'> {
  description: string | null
  blueprintSlug: string | null
  kitRows: KitItemRow[]
  chapters: { id: string; name: string; slug: string; status: string; city: string | null }[]
  plan: {
    id: string
    title: string
    spaceSlug: string
    todos: { id: string; title: string; status: string; dueAt: string | null }[]
  } | null
}

type ChannelRow = {
  id: string
  name: string
  slug: string
  description: string | null
  is_active: boolean | null
  owner_space_id: string | null
  template_id: string | null
  space_plan_id: string | null
}

const CHANNEL_COLS = 'id, name, slug, description, is_active, owner_space_id, template_id, space_plan_id'

async function spacesById(ids: string[]): Promise<Map<string, { name: string; slug: string }>> {
  if (ids.length === 0) return new Map()
  const { data } = await db().from('spaces').select('id, name, slug').in('id', ids)
  return new Map(((data ?? []) as { id: string; name: string; slug: string }[]).map((s) => [s.id, { name: s.name, slug: s.slug }]))
}

function runByOf(row: ChannelRow, spaces: Map<string, { name: string; slug: string }>): LibraryProgramSummary['runBy'] {
  const s = row.owner_space_id ? spaces.get(row.owner_space_id) : undefined
  return s ? { kind: 'space', name: s.name, slug: s.slug } : { kind: 'frequency' }
}

/** Answers whether the reader may see a Program run by this Space (null = Frequency runs it).
 *  Built by lib/programs/library-access.ts from the caller's own seats. */
type CanRead = (ownerSpaceId: string | null) => Promise<boolean>

/** Every Program the reader may see, Frequency-run first, then by name. A Program the reader may
 *  not see is dropped BEFORE its Chapters, kit and to-dos are read, so nothing about it (a row,
 *  a count, a link) can reach the page. */
export async function listLibraryPrograms(canRead: CanRead): Promise<LibraryProgramSummary[]> {
  const { data, error } = await db().from('topical_channels').select(CHANNEL_COLS).not('template_id', 'is', null)
  if (error) throw new Error(`program library: ${error.message}`)
  const all = (data ?? []) as ChannelRow[]
  const allowed = await Promise.all(all.map((r) => canRead(r.owner_space_id ?? null)))
  const rows = all.filter((_, i) => allowed[i])
  if (rows.length === 0) return []
  const ids = rows.map((r) => r.id)
  const planIds = rows.map((r) => r.space_plan_id).filter((v): v is string => !!v)

  const [spaces, chaptersRes, kitRes, todosRes] = await Promise.all([
    spacesById(rows.map((r) => r.owner_space_id).filter((v): v is string => !!v)),
    db().from('circles').select('topical_channel_id').in('topical_channel_id', ids).neq('status', 'archived'),
    db().from('program_kit_items').select('channel_id, slot, body, image_url, link_url, status').in('channel_id', ids),
    planIds.length
      ? db().from('crm_tasks').select('plan_id').in('plan_id', planIds).in('status', OPEN_TASK_STATUSES)
      : Promise.resolve({ data: [] as { plan_id: string }[] }),
  ])

  // SCAN-1593: a failed read is an error page, never "Kit 0 of N" or "No Chapters yet".
  if (chaptersRes.error) throw new Error(`program library chapters: ${chaptersRes.error.message}`)
  if (kitRes.error) throw new Error(`program library kit: ${kitRes.error.message}`)
  const chapterCount = new Map<string, number>()
  for (const c of (chaptersRes.data ?? []) as { topical_channel_id: string }[]) {
    chapterCount.set(c.topical_channel_id, (chapterCount.get(c.topical_channel_id) ?? 0) + 1)
  }
  const kitByChannel = new Map<string, KitItemRow[]>()
  for (const k of (kitRes.data ?? []) as (KitItemRow & { channel_id: string })[]) {
    const list = kitByChannel.get(k.channel_id) ?? []
    list.push(k)
    kitByChannel.set(k.channel_id, list)
  }
  const openByPlan = new Map<string, number>()
  for (const t of (todosRes.data ?? []) as { plan_id: string }[]) {
    openByPlan.set(t.plan_id, (openByPlan.get(t.plan_id) ?? 0) + 1)
  }

  return rows
    .map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      isActive: r.is_active !== false,
      runBy: runByOf(r, spaces),
      chapters: chapterCount.get(r.id) ?? 0,
      kit: kitProgress(kitByChannel.get(r.id) ?? []),
      openTodos: r.space_plan_id ? (openByPlan.get(r.space_plan_id) ?? 0) : null,
    }))
    .sort((a, b) => (a.runBy.kind === b.runBy.kind ? a.name.localeCompare(b.name) : a.runBy.kind === 'frequency' ? -1 : 1))
}

/** One Program's back end. Null when the slug is not a Program AND when the reader may not see
 *  it: the two are the same answer on purpose, so a page cannot tell an outsider that it exists. */
export async function getLibraryProgram(slug: string, canRead: CanRead): Promise<LibraryProgramDetail | null> {
  const { data, error } = await db().from('topical_channels').select(CHANNEL_COLS).eq('slug', slug).maybeSingle()
  if (error) throw new Error(`program library: ${error.message}`)
  const row = data as ChannelRow | null
  if (!row || !row.template_id) return null
  if (!(await canRead(row.owner_space_id ?? null))) return null

  const [spaces, templateRes, kitRes, chaptersRes, planRes] = await Promise.all([
    spacesById(row.owner_space_id ? [row.owner_space_id] : []),
    db().from('circle_templates').select('slug').eq('id', row.template_id).maybeSingle(),
    db().from('program_kit_items').select('slot, body, image_url, link_url, status, updated_at').eq('channel_id', row.id),
    db().from('circles').select('id, name, slug, status, city').eq('topical_channel_id', row.id).neq('status', 'archived').order('name'),
    row.space_plan_id
      ? db().from('space_plans').select('id, title, space_id').eq('id', row.space_plan_id).is('archived_at', null).maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  if (kitRes.error) throw new Error(`program library kit: ${kitRes.error.message}`)
  if (chaptersRes.error) throw new Error(`program library chapters: ${chaptersRes.error.message}`)
  let plan: LibraryProgramDetail['plan'] = null
  const planRow = planRes.data as { id: string; title: string; space_id: string } | null
  if (planRow) {
    const [planSpace, todosRes] = await Promise.all([
      spacesById([planRow.space_id]),
      db().from('crm_tasks').select('id, title, status, due_at, created_at').eq('plan_id', planRow.id).order('created_at'),
    ])
    plan = {
      id: planRow.id,
      title: planRow.title,
      spaceSlug: planSpace.get(planRow.space_id)?.slug ?? HOUSE_SPACE_SLUG,
      todos: ((todosRes.data ?? []) as { id: string; title: string; status: string; due_at: string | null }[]).map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        dueAt: t.due_at,
      })),
    }
  }

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    isActive: row.is_active !== false,
    runBy: runByOf(row, spaces),
    blueprintSlug: (templateRes.data as { slug: string } | null)?.slug ?? null,
    kitRows: (kitRes.data ?? []) as KitItemRow[],
    chapters: (chaptersRes.data ?? []) as LibraryProgramDetail['chapters'],
    plan,
  }
}

interface KitSlotWrite {
  body: string
  imageUrl: string | null
  linkUrl: string | null
  status: 'draft' | 'ready'
}

/** Who runs a Program: the Space's id, null for one Frequency runs. Undefined when the channel is
 *  not a Program at all. The Library actions read this before any write, because a Program a Space
 *  runs keeps its kit and its to-do list on THAT Space. */
export async function programOwnerSpaceId(channelId: string): Promise<string | null | undefined> {
  const { data } = await db().from('topical_channels').select('id, owner_space_id, template_id').eq('id', channelId).maybeSingle()
  const row = data as Pick<ChannelRow, 'id' | 'owner_space_id' | 'template_id'> | null
  if (!row || !row.template_id) return undefined
  return row.owner_space_id ?? null
}

/** Write one slot of one Program's kit. An empty slot is deleted, so it shows filler again. */
export async function saveKitSlot(channelId: string, slot: string, input: KitSlotWrite, profileId: string): Promise<void> {
  if (!KIT_SLOT_KEYS.has(slot)) throw new Error('That is not a kit slot.')
  const def = KIT_SLOTS.find((s) => s.key === slot)!
  const empty = def.kind === 'image' ? !input.imageUrl : def.kind === 'link' ? !input.linkUrl : !input.body.trim()
  if (empty && !input.body.trim()) {
    const { error } = await db().from('program_kit_items').delete().eq('channel_id', channelId).eq('slot', slot)
    if (error) throw new Error(error.message)
    return
  }
  const { error } = await db()
    .from('program_kit_items')
    .upsert(
      {
        channel_id: channelId,
        slot,
        body: input.body,
        image_url: input.imageUrl,
        link_url: input.linkUrl,
        status: input.status,
        updated_by: profileId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'channel_id,slot' },
    )
  if (error) throw new Error(error.message)
}

/** Give a Program its to-do list: a Plan on the Space that runs it (the Frequency Space for a house
 *  Program) holding the standard launch list, linked back through `space_plan_id`. Returns the Plan id.
 *  Refuses when the Program already has one, so a double click never makes two. */
export async function startProgramPlan(channelId: string, profileId: string): Promise<{ planId: string; spaceSlug: string }> {
  const { data } = await db().from('topical_channels').select(CHANNEL_COLS).eq('id', channelId).maybeSingle()
  const row = data as ChannelRow | null
  if (!row || !row.template_id) throw new Error('That Program no longer exists.')
  if (row.space_plan_id) throw new Error('This Program already has a to-do list.')

  let spaceId = row.owner_space_id
  let spaceSlug = ''
  if (spaceId) {
    spaceSlug = (await spacesById([spaceId])).get(spaceId)?.slug ?? ''
  } else {
    const { data: hq } = await db().from('spaces').select('id, slug').eq('slug', HOUSE_SPACE_SLUG).maybeSingle()
    const h = hq as { id: string; slug: string } | null
    if (!h) throw new Error('The Frequency Space is missing.')
    spaceId = h.id
    spaceSlug = h.slug
  }

  const { data: plan, error } = await db()
    .from('space_plans')
    .insert({
      space_id: spaceId,
      title: `${row.name} program`,
      stage: 'plan',
      status: 'active',
      target_kind: 'program',
      notes: `The to-do list for the ${row.name} Program. The kit lives in the Program Library.`,
      owner_profile_id: profileId,
      created_by: profileId,
    })
    .select('id')
    .single()
  if (error || !plan) throw new Error(error?.message ?? 'Could not start the to-do list.')
  const planId = (plan as { id: string }).id

  const { error: tasksErr } = await db()
    .from('crm_tasks')
    .insert(
      PROGRAM_TODO_TEMPLATE.map((title) => ({
        space_id: spaceId,
        plan_id: planId,
        title,
        status: 'open',
        assignee_profile_id: profileId,
        created_by: profileId,
      })),
    )
  // SCAN-1593: a Plan that is not linked is an orphan nobody can reach. Drop it (its tasks cascade) when the
  // tasks fail, or when a second click linked its own Plan first (the update then matches no row).
  const discard = async (message: string): Promise<never> => {
    await db().from('space_plans').delete().eq('id', planId)
    throw new Error(message)
  }
  if (tasksErr) return discard(tasksErr.message)

  // Only link when nobody linked one in the meantime.
  const { data: linked, error: linkErr } = await db()
    .from('topical_channels')
    .update({ space_plan_id: planId })
    .eq('id', channelId)
    .is('space_plan_id', null)
    .select('id')
  if (linkErr) return discard(linkErr.message)
  if (!linked || linked.length === 0) return discard('This Program already has a to-do list.')
  return { planId, spaceSlug }
}
