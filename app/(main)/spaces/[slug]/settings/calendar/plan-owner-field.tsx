'use client'

import { useState, useTransition } from 'react'
import { tellConnectionLost } from '@/components/studio/spark/lost-connection'
import { Select } from '@/components/ui/select'
import { isError } from '@/lib/action-result'
import type { AssigneeChoice } from '@/lib/calendar/shared-tasks-core'
import { setProjectOwner } from './project-deal-actions'

// THE OWNER OF A PROJECT, PICKED IN THE DRAWER (owner 2026-12-01: "Assignable tasks, owners, collaborators,
// notes"). The people offered are the ones a to-do can go to. Saves on change; a refusal puts it back.

export function PlanOwnerField({
  slug,
  planId,
  ownerProfileId,
  people,
  onSaved,
}: {
  slug: string
  planId: string
  ownerProfileId: string | null
  people: readonly AssigneeChoice[]
  onSaved?: () => void
}) {
  const [owner, setOwner] = useState(ownerProfileId ?? '')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const options = [
    // Every project has an owner: the empty choice shows only on one that still has none.
    ...(owner ? [] : [{ value: '', label: 'No owner yet' }]),
    ...people.map((p) => ({ value: p.value, label: p.label })),
    // An owner who has since left the team still shows, so the field never lies.
    ...(ownerProfileId && !people.some((p) => p.value === ownerProfileId) ? [{ value: ownerProfileId, label: 'A past teammate' }] : []),
  ]
  const change = (next: string) => {
    const before = owner
    setOwner(next)
    setError(null)
    start(async () => {
      const res = await setProjectOwner(slug, planId, next || null).catch(tellConnectionLost(setError))
      if (!res || isError(res)) {
        setOwner(before)
        if (res) setError(res.error)
        return
      }
      onSaved?.()
    })
  }
  return (
    <div className="grid gap-1" data-plan-owner>
      <Select id={`plan-owner-${planId}`} aria-label="Owner" value={owner} disabled={pending} onChange={(e) => change(e.target.value)} options={options} />
      {error ? <p role="alert" className="text-meta text-danger">{error}</p> : null}
    </div>
  )
}
