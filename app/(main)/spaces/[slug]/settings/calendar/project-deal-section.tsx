'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input, labelClasses } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { isError } from '@/lib/action-result'
import { formatMoney } from '@/lib/crm/pipeline-core'
import type { ProjectDeal } from '@/lib/crm/project-deals'
import { loadProjectDeal, makeProjectADeal } from './project-deal-actions'
import { updateSpaceDeal } from '../../crm/deal-actions'
import { moveSpaceDeal } from '../../crm/stage-actions'
import { DealEmailComposer } from './deal-email-composer'

// THE DEAL ON A PROJECT (owner 2026-12-01: "Deals are just a thing you can do with Projects"; ADR-2001).
// Inside the one project drawer: a project that carries a deal shows its stage, value and expected close,
// saved in place; a project without one offers "Make this a deal". Where the Space runs no pipeline, or
// the read fails, the section draws nothing, so the drawer never breaks over it. The deal's timeline and
// contact live on its full page, one link away.

type Loaded = { available: boolean; deal: ProjectDeal | null; stages: { id: string; name: string }[]; canEdit: boolean }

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

  return (
    <section aria-label="Deal" className="space-y-2 rounded-control border border-border p-3" data-project-deal>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-body-sm font-semibold text-text">Deal</h3>
        {deal ? <span className="text-meta text-muted">{formatMoney(deal.value, deal.currency)}</span> : null}
      </div>
      {deal ? (
        <>
          <DealFields key={`${deal.id}-${deal.stageId ?? ''}`} slug={slug} deal={deal} stages={stages} canEdit={canEdit} onSaved={() => { setNotice('Deal saved.'); void load(); onSaved?.() }} onError={setError} />
          {/* Email the person on the deal, with a Vera draft to start from (owner ask 2026-12-02). */}
          {canEdit ? <DealEmailComposer slug={slug} planId={planId} onSent={() => { void load(); onSaved?.() }} /> : null}
        </>
      ) : canEdit ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-body-sm text-muted">Track a value, a stage and a close date for this project.</p>
          <Button type="button" variant="secondary" size="sm" onClick={makeDeal} disabled={pending}>
            {pending ? 'Making it a deal' : 'Make this a deal'}
          </Button>
        </div>
      ) : (
        <p className="text-body-sm text-muted">No deal on this project.</p>
      )}
      {notice && !error ? <p role="status" className="text-meta text-muted">{notice}</p> : null}
      {error ? <p role="alert" className="text-body-sm text-danger">{error}</p> : null}
    </section>
  )
}

function DealFields({
  slug,
  deal,
  stages,
  canEdit,
  onSaved,
  onError,
}: {
  slug: string
  deal: ProjectDeal
  stages: { id: string; name: string }[]
  canEdit: boolean
  onSaved: () => void
  onError: (e: string | null) => void
}) {
  const [stageId, setStageId] = useState(deal.stageId ?? stages[0]?.id ?? '')
  const [value, setValue] = useState(String(deal.value ?? 0))
  const [closeDate, setCloseDate] = useState(deal.expectedCloseDate ?? '')
  const [pending, start] = useTransition()
  const id = `deal-${deal.id}`

  const save = () => {
    const amount = Number(value)
    if (!Number.isFinite(amount) || amount < 0) {
      onError('Value needs to be a number, 0 or more.')
      return
    }
    onError(null)
    start(async () => {
      if (stageId && stageId !== deal.stageId) {
        const moved = await moveSpaceDeal(slug, deal.id, stageId)
        if (isError(moved)) {
          onError(moved.error)
          return
        }
      }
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
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-1">
          <label htmlFor={`${id}-stage`} className={labelClasses}>Stage</label>
          <Select id={`${id}-stage`} value={stageId} disabled={locked} onChange={(e) => setStageId(e.target.value)} options={stages.map((s) => ({ value: s.id, label: s.name }))} />
        </div>
        <div className="grid gap-1">
          <label htmlFor={`${id}-value`} className={labelClasses}>Value ({deal.currency})</label>
          <Input id={`${id}-value`} type="number" min={0} step={1} inputMode="numeric" value={value} disabled={locked} onChange={(e) => setValue(e.target.value)} />
        </div>
        <div className="grid gap-1">
          <label htmlFor={`${id}-close`} className={labelClasses}>Expected close</label>
          <Input id={`${id}-close`} type="date" value={closeDate} disabled={locked} onChange={(e) => setCloseDate(e.target.value)} />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href={deal.href} className="text-body-sm font-semibold text-primary-strong hover:underline">
          Open the full deal
        </Link>
        {canEdit ? (
          <Button type="button" size="sm" variant="secondary" onClick={save} disabled={pending}>
            {pending ? 'Saving' : 'Save deal'}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
