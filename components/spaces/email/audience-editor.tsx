'use client'

import { useEffect, useId, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { previewSpaceAudience } from '@/lib/spaces/campaigns-actions'
import { createSpaceSegment, updateSpaceSegment } from '@/lib/spaces/segments-actions'
import { ALWAYS_LEFT_OUT, audienceCountLine, audienceViewHref } from '@/lib/spaces/email-audiences-core'
import {
  RULE_KIND_LABEL,
  kindsLeft,
  optionsFor,
  ruleLead,
  rulesToFilter,
  type AudienceRuleChoices,
  type AudienceRuleKind,
  type AudienceRuleRow,
} from '@/lib/spaces/email-audience-rules'

// NEW AUDIENCE (EMAIL-186, screen D7b). One card: a name, the rule rows ("People who went to [event]", "and who
// has a tag [Course leads]"), a live count read the way a send reads it, and Save. A saved audience is a Space
// segment (createSpaceSegment / updateSpaceSegment), so the writer's picker, "Email these people" and both send
// paths see it with no new table. The always left out note stays on the card: no rule can widen past it.

type Count = { state: 'idle' } | { state: 'counting' } | { state: 'done'; eligible: number } | { state: 'failed' }

export function AudienceEditor({
  spaceId,
  slug,
  choices,
  initial,
  trigger,
}: {
  spaceId: string
  slug: string
  choices: AudienceRuleChoices
  /** Set to edit a saved audience; left out for a new one. */
  initial?: { id: string; name: string; rows: AudienceRuleRow[] }
  trigger: 'new' | 'edit'
}) {
  const router = useRouter()
  const formId = useId()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(initial?.name ?? '')
  const [rows, setRows] = useState<AudienceRuleRow[]>(initial?.rows ?? [])
  const [count, setCount] = useState<Count>({ state: 'idle' })
  const [error, setError] = useState<string | null>(null)
  const [saving, startSaving] = useTransition()
  const filter = rulesToFilter(rows)
  const filterKey = filter ? JSON.stringify(filter) : ''

  useEffect(() => {
    if (!open || !filterKey) {
      const t = setTimeout(() => setCount({ state: 'idle' }), 0)
      return () => clearTimeout(t)
    }
    let live = true
    const t = setTimeout(() => {
      setCount({ state: 'counting' })
      previewSpaceAudience(spaceId, JSON.parse(filterKey), 'marketing')
        .then((s) => {
          if (!live) return
          setCount(s.state === 'available' || s.state === 'capped' ? { state: 'done', eligible: s.eligible } : { state: 'failed' })
        })
        .catch(() => live && setCount({ state: 'failed' }))
    }, 400)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [open, filterKey, spaceId])

  const left = kindsLeft(rows, choices)
  const setRow = (i: number, next: AudienceRuleRow) => setRows((rs) => rs.map((r, j) => (j === i ? next : r)))
  const removeRow = (i: number) => setRows((rs) => rs.filter((_, j) => j !== i))
  const addRow = (kind: AudienceRuleKind) => setRows((rs) => [...rs, { kind, value: optionsFor(kind, choices)[0]?.value ?? '' }])

  function close() {
    setOpen(false)
    setError(null)
    setName(initial?.name ?? '')
    setRows(initial?.rows ?? [])
  }

  function save() {
    setError(null)
    if (!name.trim()) return setError('Give this audience a name.')
    if (!filter) return setError('Add at least one rule.')
    startSaving(async () => {
      if (initial) {
        const res = await updateSpaceSegment(spaceId, slug, initial.id, name, filter)
        if ('error' in res) return setError(res.error)
        setOpen(false)
        router.refresh()
      } else {
        const res = await createSpaceSegment(spaceId, slug, name, filter)
        if ('error' in res) return setError(res.error)
        setOpen(false)
        router.push(audienceViewHref(slug, `seg:${res.data.id}`))
      }
    })
  }

  if (!open) {
    return trigger === 'new' ? (
      <Button type="button" variant="primary" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" className="size-4" />
        New audience
      </Button>
    ) : (
      <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(true)}>
        Edit rules
      </Button>
    )
  }

  const countWords =
    count.state === 'counting' ? 'Counting' : count.state === 'done' ? audienceCountLine(count.eligible) : count.state === 'failed' ? 'We could not count this just now' : 'Add a rule to see who gets it'

  return (
    <section aria-labelledby={`${formId}-title`} className="w-full space-y-5 rounded-card border border-border bg-surface p-5 lift-1">
      <h2 id={`${formId}-title`} className="sr-only">{initial ? `Edit ${initial.name}` : 'New audience'}</h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Audience name</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name this audience" maxLength={80} />
        </label>
        <p role="status" aria-live="polite" className="text-body-sm font-semibold text-text">{countWords}</p>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={close}>Cancel</Button>
          <Button type="button" variant="primary" loading={saving} onClick={save}>Save</Button>
        </div>
      </div>

      {rows.length > 0 && (
        <ul aria-label="Rules" className="divide-y divide-border border-y border-border">
          {rows.map((r, i) => {
            const opts = optionsFor(r.kind, choices)
            return (
              <li key={`${r.kind}-${i}`} className="flex flex-wrap items-center gap-3 py-3">
                <span className="text-body text-muted">{ruleLead(i)}</span>
                <span className="text-body font-semibold text-text">{RULE_KIND_LABEL[r.kind].toLowerCase()}</span>
                <span className="min-w-48 flex-1">
                  <Select
                    aria-label={RULE_KIND_LABEL[r.kind]}
                    value={r.value}
                    onChange={(e) => setRow(i, { ...r, value: e.target.value })}
                    options={opts}
                  />
                </span>
                <Button type="button" variant="ghost" size="sm" onClick={() => removeRow(i)}>
                  <X aria-hidden="true" className="size-4" />
                  Remove
                </Button>
              </li>
            )
          })}
        </ul>
      )}

      {left.length > 0 && (
        <div className="space-y-2">
          <p className="text-body-sm font-semibold text-text">Add a rule</p>
          <div className="flex flex-wrap gap-2">
            {left.map((k) => (
              <Button key={k} type="button" variant="secondary" size="sm" onClick={() => addRow(k)}>
                <Plus aria-hidden="true" className="size-4" />
                {RULE_KIND_LABEL[k]}
              </Button>
            ))}
          </div>
        </div>
      )}
      {left.length === 0 && rows.length === 0 && (
        <p className="text-body-sm text-muted">Once this Space has events, Circles, memberships or tags, you can build an audience from them.</p>
      )}

      {error && <p role="alert" className="text-body-sm text-danger">{error}</p>}

      <p className="rounded-control bg-canvas px-4 py-3 text-body-sm text-text">
        <span className="font-semibold">Always left out:</span> {ALWAYS_LEFT_OUT}
      </p>
    </section>
  )
}
