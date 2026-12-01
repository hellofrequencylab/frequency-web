'use client'

import { useState, useTransition } from 'react'
import { Badge } from '@/components/ui/badge'
import { Input, labelClasses } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { isError } from '@/lib/action-result'
import { dayKeyIn } from '@/lib/calendar/day-grid-nav'
import { isProjectOverdue, PROJECT_STATUSES, PROJECT_STATUS_LABELS, projectStatus, type ProjectStatus } from '@/lib/calendar/project-status'
import { setProjectSchedule } from './project-deal-actions'

// A PROJECT'S DAYS AND STATUS, IN THE DRAWER (owner 2026-12-01: the owner picks On track, At risk, Blocked
// or Done, plus an automatic Overdue flag; SCAN-1417). Start, Due and Status save on change; a refusal
// puts the field back. Overdue is never picked: it shows when the due day has passed and it is not Done.

export function ProjectScheduleFields({
  slug,
  planId,
  startOn,
  dueOn,
  status,
  timeZone,
  readOnly,
  onSaved,
}: {
  slug: string
  planId: string
  startOn: string | null
  dueOn: string | null
  status: ProjectStatus | null | undefined
  timeZone?: string | null
  readOnly: boolean
  onSaved?: () => void
}) {
  const [values, setValues] = useState({ startOn: startOn ?? '', dueOn: dueOn ?? '', status: projectStatus(status) })
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const id = `plan-schedule-${planId}`
  const overdue = isProjectOverdue({ dueOn: values.dueOn || null, status: values.status }, dayKeyIn(timeZone ?? null))

  const save = (next: typeof values) => {
    const before = values
    setValues(next)
    setError(null)
    start(async () => {
      const res = await setProjectSchedule(slug, planId, { startOn: next.startOn || null, dueOn: next.dueOn || null, status: next.status })
      if (isError(res)) {
        setValues(before)
        setError(res.error)
        return
      }
      onSaved?.()
    })
  }

  const locked = readOnly || pending
  return (
    <section aria-label="Dates and status" className="space-y-2" data-project-schedule>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-1">
          <label htmlFor={`${id}-start`} className={labelClasses}>Start</label>
          <Input id={`${id}-start`} type="date" value={values.startOn} max={values.dueOn || undefined} disabled={locked} onChange={(e) => save({ ...values, startOn: e.target.value })} />
        </div>
        <div className="grid gap-1">
          <label htmlFor={`${id}-due`} className={labelClasses}>Due</label>
          <Input id={`${id}-due`} type="date" value={values.dueOn} min={values.startOn || undefined} disabled={locked} onChange={(e) => save({ ...values, dueOn: e.target.value })} />
        </div>
        <div className="grid gap-1">
          <label htmlFor={`${id}-status`} className={labelClasses}>Status</label>
          <Select
            id={`${id}-status`}
            value={values.status}
            disabled={locked}
            onChange={(e) => save({ ...values, status: projectStatus(e.target.value) })}
            options={PROJECT_STATUSES.map((s) => ({ value: s, label: PROJECT_STATUS_LABELS[s] }))}
          />
        </div>
      </div>
      {overdue ? (
        <p className="text-body-sm" data-project-overdue>
          <Badge tone="danger">Overdue</Badge> <span className="text-muted">The due day has passed.</span>
        </p>
      ) : null}
      {error ? <p role="alert" className="text-meta text-danger">{error}</p> : null}
    </section>
  )
}
