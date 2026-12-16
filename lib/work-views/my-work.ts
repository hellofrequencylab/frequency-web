// MY WORK ACROSS SPACES, the pure half (Projects redesign build brief, step 7: "My work across Spaces,
// grouped by Space or due week"). One person's open to-dos from every Space they hold a seat in, under
// the Space each sits in or the week each is due. No React, no Supabase.

import { DUE_WEEK_LABELS, DUE_WEEK_ORDER, type DueWeekKey } from './view'
import { todoDueWeek, type TodoRow } from './todo-view'

/** The address word that opens it on To-dos: `?view=mywork`. */
export const MY_WORK_VIEW = 'mywork'

export interface MyWorkItem extends TodoRow {
  spaceId: string
  spaceSlug: string
  spaceName: string
}

export type MyWorkGrouping = 'space' | 'week'

/** `group=week` groups by due week; anything else groups by Space. */
export function parseMyWorkGrouping(raw: string | null | undefined): MyWorkGrouping {
  return raw === 'week' ? 'week' : 'space'
}

interface MyWorkGroup<T> {
  key: string
  label: string
  /** The Space's slug, when the group is a Space. */
  spaceSlug: string | null
  rows: T[]
}

const byDay = (a: TodoRow, b: TodoRow) => {
  if (a.dueDay && b.dueDay) return a.dueDay.localeCompare(b.dueDay) || a.title.localeCompare(b.title)
  return a.dueDay ? -1 : b.dueDay ? 1 : a.title.localeCompare(b.title)
}

/** The to-dos under their Spaces (the Space you are in first, then by name) or their due weeks, soonest first. */
export function groupMyWork<T extends MyWorkItem>(items: readonly T[], by: MyWorkGrouping, today: string, hereSpaceId: string | null = null): MyWorkGroup<T>[] {
  const groups = new Map<string, MyWorkGroup<T>>()
  for (const item of [...items].sort(byDay)) {
    const key = by === 'week' ? todoDueWeek(item, today) : item.spaceId
    const g = groups.get(key) ?? { key, label: by === 'week' ? DUE_WEEK_LABELS[key as DueWeekKey] : item.spaceName, spaceSlug: by === 'week' ? null : item.spaceSlug, rows: [] }
    g.rows.push(item)
    groups.set(key, g)
  }
  const out = [...groups.values()]
  if (by === 'week') return out.sort((a, b) => DUE_WEEK_ORDER.indexOf(a.key as DueWeekKey) - DUE_WEEK_ORDER.indexOf(b.key as DueWeekKey))
  return out.sort((a, b) => (a.key === hereSpaceId ? -1 : b.key === hereSpaceId ? 1 : a.label.localeCompare(b.label)))
}
