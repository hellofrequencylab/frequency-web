'use client'

import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import {
  OWNER_ANYONE,
  OWNER_ME,
  WORK_GROUPS,
  WORK_GROUP_LABELS,
  WORK_SORTS,
  WORK_SORT_LABELS,
  WORK_STATUS_FILTERS,
  WORK_STATUS_FILTER_LABELS,
  isCustomWorkView,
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
  groups = WORK_GROUPS,
  defaultGroup = 'type',
  showGroup = true,
  showSort = true,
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
}) {
  const id = useId()
  const custom = isCustomWorkView(view, defaultGroup)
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
        tone={view.owner !== OWNER_ANYONE ? 'active' : 'default'}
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
        options={WORK_STATUS_FILTERS.map((s) => ({ value: s, label: WORK_STATUS_FILTER_LABELS[s] }))}
      />
      {showSort ? (
        <Select
          id={`${id}-sort`}
          aria-label="Sort by"
          wrapperClassName="inline-block w-max max-w-full"
          tone={view.sort !== 'default' ? 'active' : 'default'}
          value={view.sort}
          onChange={(e) => onChange({ ...view, sort: e.target.value as WorkSort })}
          options={WORK_SORTS.map((s) => ({ value: s, label: s === 'default' ? WORK_SORT_LABELS[s] : `Sort: ${WORK_SORT_LABELS[s].toLowerCase()}` }))}
        />
      ) : null}
      {custom ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ group: defaultGroup, sort: 'default', owner: OWNER_ANYONE, status: 'any' })}>
          Reset
        </Button>
      ) : null}
    </div>
  )
}
