'use client'

import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import {
  OWNER_ANYONE,
  OWNER_ME,
  PROJECT_STATUS_FILTERS,
  PROJECT_WORK_GROUPS,
  WORK_GROUP_LABELS,
  WORK_SORTS,
  WORK_SORT_LABELS,
  WORK_STATUS_FILTER_LABELS,
  type WorkGroup,
  type WorkSort,
  type WorkStatusFilter,
  type WorkView,
} from '@/lib/work-views/view'

// THE VIEW BAR (owner 2026-12-15: "controls everywhere... minimal control sets and maximum ease of use").
// One row, the same on every work screen: Group, who, status and Sort. Each is a native select, so a
// phone gets its own picker sheet and a keyboard gets type-ahead for free. The bar holds no state: the
// view lives in the address (lib/work-views/view.ts), so a view is a link.

interface Person {
  id: string
  name: string
}

export function ViewBar({
  view,
  onChange,
  people,
  viewerId,
  groups = PROJECT_WORK_GROUPS,
  defaultGroup = 'type',
  showGroup = true,
  showSort = true,
  statuses = PROJECT_STATUS_FILTERS,
  statusLabels,
  sorts = WORK_SORTS,
  defaultSortLabel = WORK_SORT_LABELS.default,
  defaultOwner = OWNER_ANYONE,
}: {
  view: WorkView
  onChange: (next: WorkView) => void
  people: readonly Person[]
  viewerId: string | null
  /** The groupings this screen can draw. */
  groups?: readonly WorkGroup[]
  /** The grouping this layout wears when the address names none: Reset returns to it. */
  defaultGroup?: WorkGroup
  /** A layout with fixed columns (the Board) has no Group or Sort of its own yet. */
  showGroup?: boolean
  showSort?: boolean
  /** The statuses this screen filters by, and any it words its own way (a to-do screen's are To do, Doing). */
  statuses?: readonly WorkStatusFilter[]
  statusLabels?: Partial<Record<WorkStatusFilter, string>>
  /** The sorts this screen offers, and what its own plain order is called. */
  sorts?: readonly WorkSort[]
  defaultSortLabel?: string
  /** Whose rows the screen opens on: Reset returns to it (To-dos opens on Mine). */
  defaultOwner?: string
}) {
  const id = useId()
  const custom = view.group !== defaultGroup || view.sort !== 'default' || view.owner !== defaultOwner || view.status !== 'any'
  const ownerOptions = [
    { value: OWNER_ANYONE, label: 'Anyone' },
    ...(viewerId ? [{ value: OWNER_ME, label: 'Mine' }] : []),
    ...people.filter((p) => p.id !== viewerId).map((p) => ({ value: p.id, label: p.name })),
  ]
  // A link can name someone who has since left the team: keep the option so the select shows the truth.
  if (!ownerOptions.some((o) => o.value === view.owner)) ownerOptions.push({ value: view.owner, label: 'Someone not on the team' })

  return (
    <div role="group" aria-label="View" data-view-bar className="flex flex-wrap items-center gap-2">
      {showGroup ? (
        <Select
          id={`${id}-group`}
          aria-label="Group by"
          wrapperClassName="inline-block w-max max-w-full"
          tone={view.group !== defaultGroup ? 'active' : 'default'}
          value={view.group}
          onChange={(e) => onChange({ ...view, group: e.target.value as WorkGroup })}
          options={groups.map((g) => ({ value: g, label: g === 'none' ? WORK_GROUP_LABELS[g] : `By ${WORK_GROUP_LABELS[g].toLowerCase()}` }))}
        />
      ) : null}
      <Select
        id={`${id}-owner`}
        aria-label="Whose"
        wrapperClassName="inline-block w-max max-w-full"
        tone={view.owner !== defaultOwner ? 'active' : 'default'}
        value={view.owner}
        onChange={(e) => onChange({ ...view, owner: e.target.value })}
        options={ownerOptions}
      />
      <Select
        id={`${id}-status`}
        aria-label="Status"
        wrapperClassName="inline-block w-max max-w-full"
        tone={view.status !== 'any' ? 'active' : 'default'}
        value={view.status}
        onChange={(e) => onChange({ ...view, status: e.target.value as WorkStatusFilter })}
        options={statuses.map((s) => ({ value: s, label: statusLabels?.[s] ?? WORK_STATUS_FILTER_LABELS[s] }))}
      />
      {showSort ? (
        <Select
          id={`${id}-sort`}
          aria-label="Sort by"
          wrapperClassName="inline-block w-max max-w-full"
          tone={view.sort !== 'default' ? 'active' : 'default'}
          value={view.sort}
          onChange={(e) => onChange({ ...view, sort: e.target.value as WorkSort })}
          options={sorts.map((s) => ({ value: s, label: s === 'default' ? defaultSortLabel : `Sort: ${WORK_SORT_LABELS[s].toLowerCase()}` }))}
        />
      ) : null}
      {custom ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ group: defaultGroup, sort: 'default', owner: defaultOwner, status: 'any' })}>
          Reset
        </Button>
      ) : null}
    </div>
  )
}
