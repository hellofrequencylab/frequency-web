'use client'

import { useState, useTransition } from 'react'
import { Select } from '@/components/ui/select'
import { isError } from '@/lib/action-result'
import { PROJECT_CATEGORIES, projectCategory } from '@/lib/calendar/plans-place'
import { setProjectCategory } from './project-deal-actions'

// A PROJECT'S CATEGORY, PICKED IN THE DRAWER (owner 2026-12-02: "I need to be able to categorize each project.
// I want each category to show here."). To Do, Events or Deals: the same three the Projects chips and the
// List's groups read. Saves on change; a refusal puts it back.

export function PlanCategoryField({
  slug,
  planId,
  targetKind,
  onSaved,
}: {
  slug: string
  planId: string
  targetKind: string
  /** Hears the stored type the server wrote, so the drawer's own form never saves the old one back. */
  onSaved?: (targetKind: string) => void
}) {
  const [category, setCategory] = useState<string>(projectCategory(targetKind))
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const change = (next: string) => {
    const before = category
    setCategory(next)
    setError(null)
    start(async () => {
      const res = await setProjectCategory(slug, planId, next)
      if (isError(res)) {
        setCategory(before)
        setError(res.error)
        return
      }
      onSaved?.(res.data.targetKind)
    })
  }
  return (
    <div className="grid gap-1" data-plan-category>
      <Select
        id={`plan-category-${planId}`}
        aria-label="Category"
        value={category}
        disabled={pending}
        onChange={(e) => change(e.target.value)}
        options={PROJECT_CATEGORIES.map((c) => ({ value: c.key, label: c.label }))}
      />
      {error ? <p role="alert" className="text-meta text-danger">{error}</p> : null}
    </div>
  )
}
