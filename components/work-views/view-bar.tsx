'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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
// One row, the same on every work screen: Group, who, status, Sort and (on a List) Show. Each is a native select, so a
// phone gets its own picker sheet and a keyboard gets type-ahead for free. The bar holds no state: the
// view lives in the address (lib/work-views/view.ts), so a view is a link.

interface Person {
  id: string
  name: string
}

interface ViewColumn {
  key: string
  label: string
}

// SHOW (Projects redesign build brief, step 3): which columns the List draws. A small panel of
// checkboxes under its button. The choice rides in the address like the rest of the view, so a saved
// view keeps its columns. Escape or a click outside closes it.
function ShowColumns({ columns, hidden, onChange }: { columns: readonly ViewColumn[]; hidden: readonly string[]; onChange: (hidden: string[]) => void }) {
  const [open, setOpen] = useState(false)
  // The panel hangs from whichever edge of the button keeps it on screen.
  const [fromRight, setFromRight] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const toggle = () => {
    const box = ref.current?.getBoundingClientRect()
    if (box && typeof window !== 'undefined') setFromRight(box.left > window.innerWidth / 2)
    setOpen((v) => !v)
  }
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={ref} className="relative" data-view-show>
      <Button type="button" variant="secondary" size="sm" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={toggle}>
        Show
      </Button>
      {open ? (
        <fieldset id={panelId} className={`absolute ${fromRight ? 'right-0' : 'left-0'} top-full z-50 mt-1 flex w-max min-w-44 max-w-[calc(100vw-2rem)] flex-col gap-1 rounded-card border border-border bg-surface p-3 shadow-pop`}>
          <legend className="sr-only">Columns to show</legend>
          {columns.map((c) => (
            <div key={c.key} className="block" data-view-show-option>
              <Checkbox
                label={c.label}
                checked={!hidden.includes(c.key)}
                onChange={(e) => onChange(e.target.checked ? hidden.filter((h) => h !== c.key) : [...hidden, c.key])}
              />
            </div>
          ))}
        </fieldset>
      ) : null}
    </div>
  )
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
  columns,
  hidden = [],
  onHiddenChange,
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
  /** The List's columns a person can show or hide (Show). Absent on a layout with no columns. */
  columns?: readonly ViewColumn[]
  hidden?: readonly string[]
  onHiddenChange?: (hidden: string[]) => void
}) {
  const id = useId()
  const [sheet, setSheet] = useState(false)
  const custom = view.group !== defaultGroup || view.sort !== 'default' || view.owner !== defaultOwner || view.status !== 'any'
  const ownerOptions = [
    { value: OWNER_ANYONE, label: 'Anyone' },
    ...(viewerId ? [{ value: OWNER_ME, label: 'Mine' }] : []),
    ...people.filter((p) => p.id !== viewerId).map((p) => ({ value: p.id, label: p.name })),
  ]
  // A link can name someone who has since left the team: keep the option so the select shows the truth.
  if (!ownerOptions.some((o) => o.value === view.owner)) ownerOptions.push({ value: view.owner, label: 'Someone not on the team' })

  // The same controls draw twice: in a row on a wide page, and stacked in the phone's sheet while it is open.
  const controls = (prefix: string, stacked: boolean) => (
    <>
      {showGroup ? (
        <Select
          id={`${prefix}-group`}
          aria-label="Group by"
          wrapperClassName={stacked ? 'block w-full' : 'inline-block w-max max-w-full'}
          tone={view.group !== defaultGroup ? 'active' : 'default'}
          value={view.group}
          onChange={(e) => onChange({ ...view, group: e.target.value as WorkGroup })}
          options={groups.map((g) => ({ value: g, label: g === 'none' ? WORK_GROUP_LABELS[g] : `By ${WORK_GROUP_LABELS[g].toLowerCase()}` }))}
        />
      ) : null}
      <Select
        id={`${prefix}-owner`}
        aria-label="Whose"
        wrapperClassName={stacked ? 'block w-full' : 'inline-block w-max max-w-full'}
        tone={view.owner !== defaultOwner ? 'active' : 'default'}
        value={view.owner}
        onChange={(e) => onChange({ ...view, owner: e.target.value })}
        options={ownerOptions}
      />
      <Select
        id={`${prefix}-status`}
        aria-label="Status"
        wrapperClassName={stacked ? 'block w-full' : 'inline-block w-max max-w-full'}
        tone={view.status !== 'any' ? 'active' : 'default'}
        value={view.status}
        onChange={(e) => onChange({ ...view, status: e.target.value as WorkStatusFilter })}
        options={statuses.map((s) => ({ value: s, label: statusLabels?.[s] ?? WORK_STATUS_FILTER_LABELS[s] }))}
      />
      {showSort ? (
        <Select
          id={`${prefix}-sort`}
          aria-label="Sort by"
          wrapperClassName={stacked ? 'block w-full' : 'inline-block w-max max-w-full'}
          tone={view.sort !== 'default' ? 'active' : 'default'}
          value={view.sort}
          onChange={(e) => onChange({ ...view, sort: e.target.value as WorkSort })}
          options={sorts.map((s) => ({ value: s, label: s === 'default' ? defaultSortLabel : `Sort: ${WORK_SORT_LABELS[s].toLowerCase()}` }))}
        />
      ) : null}
      {columns?.length && onHiddenChange ? (
        stacked ? (
          <fieldset className="flex flex-col gap-1" data-view-show>
            <legend className="mb-1 text-meta text-muted">Show</legend>
            {columns.map((c) => (
              <div key={c.key} className="block" data-view-show-option>
                <Checkbox label={c.label} checked={!hidden.includes(c.key)} onChange={(e) => onHiddenChange(e.target.checked ? hidden.filter((h) => h !== c.key) : [...hidden, c.key])} />
              </div>
            ))}
          </fieldset>
        ) : (
          <ShowColumns columns={columns} hidden={hidden} onChange={onHiddenChange} />
        )
      ) : null}
      {custom ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ group: defaultGroup, sort: 'default', owner: defaultOwner, status: 'any' })}>
          Reset
        </Button>
      ) : null}
    </>
  )
  const changes = [view.group !== defaultGroup, view.sort !== 'default', view.owner !== defaultOwner, view.status !== 'any'].filter(Boolean).length

  // ON A PHONE THE BAR FOLDS INTO ONE BUTTON (Projects redesign build brief, step 8): "View" opens a sheet
  // from the bottom with the same controls stacked, so a narrow screen is not three rows of pickers.
  return (
    <div role="group" aria-label="View" data-view-bar>
      <div className="hidden flex-wrap items-center gap-2 md:flex">{controls(id, false)}</div>
      <div className="md:hidden">
        <Button type="button" variant="secondary" size="sm" aria-haspopup="dialog" onClick={() => setSheet(true)} data-view-button>
          {changes > 0 ? `View · ${changes} changed` : 'View'}
        </Button>
      </div>
      <Dialog open={sheet} onClose={() => setSheet(false)} ariaLabel="View" align="bottom" className="max-w-md">
        <div className="flex max-h-[90vh] w-full flex-col gap-3 overflow-y-auto rounded-t-card bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-card" data-view-sheet>
          <h2 className="text-body font-semibold text-text">View</h2>
          {controls(`${id}-sheet`, true)}
          <Button type="button" onClick={() => setSheet(false)}>
            Done
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
