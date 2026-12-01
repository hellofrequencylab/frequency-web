'use client'

import { useEffect, useState, useTransition } from 'react'
import { X } from 'lucide-react'
import { Select } from '@/components/ui/select'
import { isError } from '@/lib/action-result'
import type { AssigneeChoice } from '@/lib/calendar/shared-tasks-core'
import { listPlanCollaborators, setPlanCollaborator } from './collaborator-actions'

// COLLABORATORS (SCAN-1411, ADR-2001): who is working a project, beside its owner. A row of names in
// the project drawer; the team that runs the project adds someone from its own list or takes them off.
// It loads on its own, so the drawer never waits on it, and it stays quiet when it cannot load (the
// table may not be applied yet, or the caller only reads a shared project).

export function PlanCollaborators({ slug, planId, readOnly = false }: { slug: string; planId: string; readOnly?: boolean }) {
  const [members, setMembers] = useState<AssigneeChoice[]>([])
  const [choices, setChoices] = useState<AssigneeChoice[]>([])
  const [canEdit, setCanEdit] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  useEffect(() => {
    let live = true
    listPlanCollaborators(slug, planId)
      .then((res) => {
        if (!live || isError(res)) return
        setMembers(res.data.members)
        setChoices(res.data.choices)
        setCanEdit(res.data.canEdit)
      })
      .catch(() => {})
      .finally(() => {
        if (live) setLoaded(true)
      })
    return () => {
      live = false
    }
  }, [slug, planId])

  const editable = canEdit && !readOnly
  const change = (person: AssigneeChoice, on: boolean) => {
    setError(null)
    const before = members
    setMembers(on ? [...members, person] : members.filter((m) => m.value !== person.value))
    start(async () => {
      const res = await setPlanCollaborator(slug, planId, person.value, on)
      if (isError(res)) {
        setMembers(before)
        setError(res.error)
      }
    })
  }

  if (!loaded) return null
  const onIt = new Set(members.map((m) => m.value))
  const addable = choices.filter((c) => !onIt.has(c.value))

  return (
    <section aria-label="Collaborators" className="space-y-2" data-plan-collaborators>
      <h3 className="text-body-sm font-semibold text-text">Collaborators</h3>
      {members.length === 0 ? (
        <p className="text-body-sm text-muted">{editable ? 'Nobody yet. Add the people working this project.' : 'Nobody added yet.'}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {members.map((m) => (
            <li key={m.value} className="inline-flex items-center gap-1 rounded-pill border border-border bg-surface-elevated py-1 pl-3 pr-1 text-body-sm text-text">
              {m.label}
              {editable ? (
                <button
                  type="button"
                  onClick={() => change(m, false)}
                  disabled={pending}
                  aria-label={`Take ${m.label} off this project`}
                  className="rounded-pill p-1 text-muted hover:bg-canvas hover:text-text"
                >
                  <X aria-hidden className="h-3.5 w-3.5" />
                </button>
              ) : (
                <span className="pr-2" />
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && addable.length ? (
        <Select
          aria-label="Add a collaborator"
          value=""
          disabled={pending}
          onChange={(e) => {
            const person = addable.find((c) => c.value === e.target.value)
            if (person) change(person, true)
          }}
          options={[{ value: '', label: 'Add someone' }, ...addable]}
        />
      ) : null}
      {error ? (
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      ) : null}
    </section>
  )
}
