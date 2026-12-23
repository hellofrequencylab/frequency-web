'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { chipClasses } from '@/components/ui/chip'
import { Input, labelClasses } from '@/components/ui/field'
import { isError } from '@/lib/action-result'
import { DEAL_VALUE_TOO_BIG, formatMoney, MAX_DEAL_VALUE } from '@/lib/crm/pipeline-core'
import type { ProjectDeal } from '@/lib/crm/project-deals'
import { loadProjectDeal, makeProjectADeal } from './project-deal-actions'
import { updateSpaceDeal } from '../../crm/deal-actions'
import { moveSpaceDeal } from '../../crm/stage-actions'
import { DealEmailComposer } from './deal-email-composer'

// THE DEAL ON A PROJECT (owner 2026-12-01: "Deals are just a thing you can do with Projects"; ADR-2001).
//
// DEAL-FIRST (owner 2026-12-02: "get a lil swanky on this... clarify and minimize the options... include a
// messaging box... Vera has a message ready to send"). The pattern the better CRMs share (Attio, Pipedrive,
// HubSpot's record view): where the deal stands as one row of stages you tap, the money in one line, and the
// next message open and ready, with everything else one fold down. So a deal shows:
//   1. the stage row: every stage of the pipeline as a chip, the current one filled; a tap moves the deal;
//   2. value and expected close, saved only when changed;
//   3. the message box, already holding Vera's draft (deal-email-composer.tsx); a person edits and sends.
// A project without a deal offers "Make this a deal". Where the Space runs no pipeline, or the read fails,
// the section draws nothing, so the drawer never breaks over it.

type Stage = { id: string; name: string; kind: string }
type Loaded = { available: boolean; deal: ProjectDeal | null; stages: Stage[]; canEdit: boolean }

export function ProjectDealSection({ slug, planId, readOnly, onSaved }: { slug: string; planId: string; readOnly: boolean; onSaved?: () => void }) {
  const [state, setState] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const load = () =>
    loadProjectDeal(slug, planId)
      .then((res) => setState(isError(res) ? null : res.data))
      .catch(() => setState(null))

  useEffect(() => {
    if (readOnly) return
    let live = true
    loadProjectDeal(slug, planId)
      .then((res) => {
        if (live) setState(isError(res) ? null : res.data)
      })
      .catch(() => {
        if (live) setState(null)
      })
    return () => {
      live = false
    }
  }, [slug, planId, readOnly])

  if (readOnly || !state?.available) return null
  const { deal, stages, canEdit } = state

  const makeDeal = () => {
    setError(null)
    start(async () => {
      const res = await makeProjectADeal(slug, planId)
      if (isError(res)) {
        setError(res.error)
        return
      }
      await load()
      onSaved?.()
    })
  }

  if (!deal) {
    return (
      <section aria-label="Deal" className="space-y-2 rounded-control border border-border p-3" data-project-deal>
        {canEdit ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-body-sm text-muted">Track a value, a stage and a close date for this project.</p>
            <Button type="button" variant="secondary" size="sm" onClick={makeDeal} disabled={pending}>
              {pending ? 'Making it a deal' : 'Make this a deal'}
            </Button>
          </div>
        ) : (
          <p className="text-body-sm text-muted">No deal on this project.</p>
        )}
        {error ? <p role="alert" className="text-body-sm text-danger">{error}</p> : null}
      </section>
    )
  }

  const saved = (words: string) => {
    setNotice(words)
    void load()
    onSaved?.()
  }

  return (
    <div className="space-y-4" data-project-deal-workspace>
      <section aria-label="Deal" className="space-y-3 rounded-card border border-border bg-surface-elevated p-4" data-project-deal>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-body font-semibold text-text">Deal</h3>
          <span className="text-lead font-bold text-text" data-deal-value>{formatMoney(deal.value, deal.currency)}</span>
        </div>
        <StageRow key={`stages-${deal.stageId ?? ''}`} slug={slug} deal={deal} stages={stages} canEdit={canEdit} onMoved={(name) => saved(`Moved to ${name}.`)} onError={setError} />
        <DealFields key={`${deal.id}-${deal.value}-${deal.expectedCloseDate ?? ''}`} slug={slug} deal={deal} canEdit={canEdit} onSaved={() => saved('Deal saved.')} onError={setError} />
        {notice && !error ? <p role="status" className="text-meta text-muted">{notice}</p> : null}
        {error ? <p role="alert" className="text-body-sm text-danger">{error}</p> : null}
      </section>
      {/* The next message, open and ready (owner ask 2026-12-02). */}
      {canEdit ? <DealEmailComposer slug={slug} planId={planId} onSent={() => saved('Sent. It is logged on the deal.')} /> : null}
    </div>
  )
}

/** Every stage as a chip, in pipeline order; the current one is filled. A tap moves the deal there. */
function StageRow({
  slug,
  deal,
  stages,
  canEdit,
  onMoved,
  onError,
}: {
  slug: string
  deal: ProjectDeal
  stages: Stage[]
  canEdit: boolean
  onMoved: (name: string) => void
  onError: (e: string | null) => void
}) {
  const [current, setCurrent] = useState(deal.stageId ?? '')
  const [pending, start] = useTransition()
  const move = (stage: Stage) => {
    if (!canEdit || stage.id === current) return
    const was = current
    setCurrent(stage.id)
    onError(null)
    start(async () => {
      const res = await moveSpaceDeal(slug, deal.id, stage.id, was || null)
      if (isError(res)) {
        setCurrent(was)
        onError(res.error)
        return
      }
      onMoved(stage.name)
    })
  }
  return (
    <div className="space-y-1">
      <p className={labelClasses} id={`deal-stages-${deal.id}`}>Stage</p>
      <ul className="flex flex-wrap gap-2" aria-labelledby={`deal-stages-${deal.id}`} data-deal-stages>
        {stages.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              className={chipClasses(s.id === current)}
              aria-pressed={s.id === current}
              disabled={!canEdit || pending}
              data-stage-kind={s.kind}
              onClick={() => move(s)}
            >
              {s.name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Value and expected close. The Save button shows only once something changed. */
function DealFields({
  slug,
  deal,
  canEdit,
  onSaved,
  onError,
}: {
  slug: string
  deal: ProjectDeal
  canEdit: boolean
  onSaved: () => void
  onError: (e: string | null) => void
}) {
  const [value, setValue] = useState(String(deal.value ?? 0))
  const [closeDate, setCloseDate] = useState(deal.expectedCloseDate ?? '')
  const [pending, start] = useTransition()
  const id = `deal-${deal.id}`
  const dirty = value !== String(deal.value ?? 0) || closeDate !== (deal.expectedCloseDate ?? '')

  const save = () => {
    const amount = Number(value)
    if (!Number.isFinite(amount) || amount < 0) {
      onError('Value needs to be a number, 0 or more.')
      return
    }
    if (amount > MAX_DEAL_VALUE) {
      onError(DEAL_VALUE_TOO_BIG)
      return
    }
    onError(null)
    start(async () => {
      const res = await updateSpaceDeal(slug, deal.id, { value: amount, expectedCloseDate: closeDate || null })
      if (isError(res)) {
        onError(res.error)
        return
      }
      onSaved()
    })
  }

  const locked = !canEdit || pending
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="grid gap-1">
        <label htmlFor={`${id}-value`} className={labelClasses}>Value ({deal.currency})</label>
        <Input id={`${id}-value`} className="w-32" type="number" min={0} step={1} inputMode="numeric" value={value} disabled={locked} onChange={(e) => setValue(e.target.value)} />
      </div>
      <div className="grid gap-1">
        <label htmlFor={`${id}-close`} className={labelClasses}>Expected close</label>
        <Input id={`${id}-close`} className="w-44" type="date" value={closeDate} disabled={locked} onChange={(e) => setCloseDate(e.target.value)} />
      </div>
      <div className="ml-auto flex items-center gap-3">
        <Link href={deal.href} className="text-body-sm font-semibold text-primary-strong hover:underline">
          Full deal
        </Link>
        {canEdit && dirty ? (
          <Button type="button" size="sm" variant="secondary" onClick={save} disabled={pending}>
            {pending ? 'Saving' : 'Save'}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
