'use client'

import { askConfirm } from '@/lib/ui/ask'
import { useRef, useState, useTransition, type FormEvent } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog } from '@/components/ui/dialog'
import { Input, labelClasses } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import type { SuiteTeamMember } from '@/components/calendar-suite/suite-types'
import { isError } from '@/lib/action-result'
import { DEAL_VALUE_TOO_BIG, formatMoney, MAX_DEAL_VALUE } from '@/lib/crm/pipeline-core'
import { dealTodoLine, type ProjectDeal } from '@/lib/crm/project-deals'
import { shortDateLabel } from '@/lib/calendar/short-date'
import { deleteSpaceDeal, updateSpaceDeal, toggleSpaceDealTask } from '../../crm/deal-actions'
import { moveSpaceDeal } from '../../crm/stage-actions'

// ONE DEAL, THE PROJECT DRAWER (SCAN-1410, ADR-2001). A deal on the Projects page opens in the same
// right-hand drawer a Plan does: title pinned on top, the body scrolls, Save pinned at the bottom. It
// edits the fields a team changes most (stage, owner, value, close date) and ticks the deal's to-dos in
// place; the full deal page keeps the timeline, notes and the client project card. Every write goes
// through the Space deal actions, which re-check the manage gate and the deal's Space on the server.

export function DealDrawer({
  slug,
  deal,
  stages,
  team,
  readOnly = false,
  onClose,
  onSaved,
  onStartProject,
}: {
  slug: string
  deal: ProjectDeal | null
  stages: { id: string; name: string }[]
  team: SuiteTeamMember[]
  readOnly?: boolean
  onClose: () => void
  onSaved: () => void
  /** Start this deal's project and open it (owner 2026-12-01: "Deals are just a thing you can do with Projects"). */
  onStartProject?: () => void
}) {
  return (
    <Dialog
      open={deal !== null}
      onClose={onClose}
      align="drawer"
      ariaLabelledBy="deal-drawer-title"
      className="flex w-full max-w-xl flex-col bg-surface shadow-pop"
    >
      {/* Keyed by the deal, so opening another deal starts from its own values. */}
      {deal ? <DealForm key={deal.id} slug={slug} deal={deal} stages={stages} team={team} readOnly={readOnly} onClose={onClose} onSaved={onSaved} onStartProject={onStartProject} /> : null}
    </Dialog>
  )
}

function DealForm({
  slug,
  deal,
  stages,
  team,
  readOnly,
  onClose,
  onSaved,
  onStartProject,
}: {
  slug: string
  deal: ProjectDeal
  stages: { id: string; name: string }[]
  team: SuiteTeamMember[]
  readOnly: boolean
  onClose: () => void
  onSaved: () => void
  onStartProject?: () => void
}) {
  const [stageId, setStageId] = useState(deal.stageId ?? stages[0]?.id ?? '')
  // The stage this person last saw or set. The server moves the deal only if it is still there, and a
  // refresh behind the drawer never turns a teammate's move into one of ours.
  const seenStage = useRef(deal.stageId)
  // The version our own move replaced, so the save after it is not mistaken for a teammate's edit.
  const movedFrom = useRef<string | null>(null)
  const [ownerId, setOwnerId] = useState(deal.ownerId ?? '')
  const [value, setValue] = useState(String(deal.value ?? 0))
  const [closeDate, setCloseDate] = useState(deal.expectedCloseDate ?? '')
  const [todos, setTodos] = useState(deal.todos)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, start] = useTransition()

  // The owner may be someone no longer on the team: keep them in the list so the field never lies.
  const ownerOptions = [
    { value: '', label: 'No owner' },
    ...team.map((m) => ({ value: m.id, label: m.name })),
    ...(deal.ownerId && !team.some((m) => m.id === deal.ownerId) ? [{ value: deal.ownerId, label: deal.ownerName ?? 'A past teammate' }] : []),
  ]

  const save = (e: FormEvent) => {
    e.preventDefault()
    const amount = Number(value)
    if (!Number.isFinite(amount) || amount < 0) {
      setError('Value needs to be a number, 0 or more.')
      return
    }
    if (amount > MAX_DEAL_VALUE) {
      setError(DEAL_VALUE_TOO_BIG)
      return
    }
    setError(null)
    setNotice(null)
    start(async () => {
      if (stageId && stageId !== seenStage.current) {
        const moved = await moveSpaceDeal(slug, deal.id, stageId, seenStage.current)
        if (isError(moved)) {
          setError(moved.error)
          return
        }
        seenStage.current = stageId
        movedFrom.current = deal.updatedAt ?? null
      }
      const res = await updateSpaceDeal(slug, deal.id, {
        expectedUpdatedAt: movedFrom.current === deal.updatedAt ? undefined : deal.updatedAt,
        value: amount,
        ownerId: ownerId || null,
        expectedCloseDate: closeDate || null,
      })
      if (isError(res)) {
        setError(res.error)
        return
      }
      setNotice('Saved.')
      onSaved()
    })
  }

  // A deal that should not be on the board at all goes for good (owner 2026-12-01: "just delete a
  // mutafucka and make it go away forever").
  const remove = async () => {
    if (!(await askConfirm('Delete this deal forever? Its notes and timeline go with it. This cannot be undone.'))) return
    setError(null)
    setNotice(null)
    start(async () => {
      const res = await deleteSpaceDeal(slug, deal.id)
      if (isError(res)) {
        setError(res.error)
        return
      }
      onSaved()
      onClose()
    })
  }

  const toggle = (taskId: string, done: boolean) => {
    setTodos((list) => list.map((t) => (t.id === taskId ? { ...t, done } : t)))
    start(async () => {
      const res = await toggleSpaceDealTask(slug, taskId, deal.id, done)
      if (isError(res)) {
        setTodos((list) => list.map((t) => (t.id === taskId ? { ...t, done: !done } : t)))
        setError(res.error)
        return
      }
      onSaved()
    })
  }

  return (
    <form onSubmit={save} className="flex min-h-0 flex-1 flex-col" data-deal-drawer>
      <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <p className="eyebrow text-muted">Deal</p>
          <h2 id="deal-drawer-title" className="break-words text-lead font-bold text-text">{deal.title}</h2>
          <p className="text-meta text-muted">
            {[deal.contactName, formatMoney(deal.value, deal.currency)].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={pending} aria-label="Close this deal">
          Close
        </Button>
      </header>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-4" data-deal-drawer-body>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1">
            <label htmlFor="deal-stage" className={labelClasses}>Stage</label>
            <Select id="deal-stage" value={stageId} disabled={readOnly || pending} onChange={(e) => setStageId(e.target.value)} options={stages.map((s) => ({ value: s.id, label: s.name }))} />
          </div>
          <div className="grid gap-1">
            <label htmlFor="deal-owner" className={labelClasses}>Owner</label>
            <Select id="deal-owner" value={ownerId} disabled={readOnly || pending} onChange={(e) => setOwnerId(e.target.value)} options={ownerOptions} />
          </div>
          <div className="grid gap-1">
            <label htmlFor="deal-value" className={labelClasses}>Value ({deal.currency})</label>
            <Input id="deal-value" type="number" min={0} step={1} inputMode="numeric" value={value} disabled={readOnly || pending} onChange={(e) => setValue(e.target.value)} />
          </div>
          <div className="grid gap-1">
            <label htmlFor="deal-close" className={labelClasses}>Expected close</label>
            <Input id="deal-close" type="date" value={closeDate} disabled={readOnly || pending} onChange={(e) => setCloseDate(e.target.value)} />
          </div>
        </div>

        <section aria-label="To-dos" className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-body-sm font-semibold text-text">To-dos</h3>
            <span className="text-meta text-muted">{dealTodoLine(todos)}</span>
          </div>
          {todos.length === 0 ? (
            <p className="text-body-sm text-muted">No to-dos on this deal yet. Add them on the full deal.</p>
          ) : (
            <ul className="space-y-2">
              {todos.map((t) => (
                <li key={t.id} className="flex items-start justify-between gap-3 rounded-control border border-border px-3 py-2">
                  <Checkbox
                    checked={t.done}
                    disabled={readOnly || pending}
                    onChange={(e) => toggle(t.id, e.target.checked)}
                    label={<span className={t.done ? 'text-muted line-through' : 'text-text'}>{t.title}</span>}
                  />
                  {t.dueAt ? <span className="shrink-0 text-meta text-muted">{shortDateLabel(t.dueAt.slice(0, 10))}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        {onStartProject && !readOnly ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-dashed border-border px-3 py-2">
            <p className="text-body-sm text-muted">This deal has no project yet. Its project holds the to-dos, people, notes and dates.</p>
            <Button type="button" variant="secondary" size="sm" onClick={onStartProject} disabled={pending}>
              Open as a project
            </Button>
          </div>
        ) : null}

        <Link href={deal.href} className="inline-flex text-body-sm font-semibold text-primary-strong hover:underline">
          Open the full deal: notes, timeline and client project
        </Link>
      </div>

      <footer className="space-y-2 border-t border-border bg-surface px-5 py-3">
        {notice && (
          <p role="status" className="text-body-sm text-text">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="text-body-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {!readOnly && (
            <Button type="button" variant="dangerOutline" size="sm" onClick={remove} disabled={pending} className="mr-auto">
              Delete deal
            </Button>
          )}
          <Button type="button" variant="secondary" size="sm" onClick={onClose} disabled={pending}>
            Close
          </Button>
          {!readOnly && (
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? 'Saving' : 'Save deal'}
            </Button>
          )}
        </div>
      </footer>
    </form>
  )
}
