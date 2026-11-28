'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight, Loader2, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { Banner } from '@/components/admin/status'
import { cn } from '@/lib/utils'
import { isError, type ActionResult } from '@/lib/action-result'
import { formatMoney, type CrmDeal, type CrmStage } from '@/lib/crm/pipeline-core'
import { useDragDeal } from '@/components/crm/use-drag-deal'

// A SPACE'S OWN WORKING BOARD (SCAN-1390). The manager view of /spaces/<slug>/crm?view=pipeline: add
// a deal, drag it between stages, or tap the arrows (touch and keyboard). Every change goes through a
// server action that re-checks manage access and the crm function and is bound to this Space
// (lib/crm/stages.ts; space-pipeline.tsx hands them in bound to the slug), so this layer is fast
// feedback only. A non-manager never mounts it; they get
// the read-only columns in space-pipeline.tsx.

function stageDotClass(kind: CrmStage['kind']): string {
  return kind === 'won' ? 'bg-success' : kind === 'lost' ? 'bg-danger' : 'bg-primary'
}

export function SpacePipelineBoard({
  stages,
  deals,
  moveDeal,
  addDeal,
}: {
  stages: CrmStage[]
  deals: CrmDeal[]
  /** The Space's move action, already bound to its slug by the server component. */
  moveDeal: (dealId: string, stageId: string) => Promise<ActionResult>
  /** The Space's add action, already bound to its slug. */
  addDeal: (input: { title: string; contactName?: string | null; value?: number | null; stageId?: string | null }) => Promise<ActionResult<{ id: string }>>
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [contact, setContact] = useState('')
  const [value, setValue] = useState('')
  const [stageId, setStageId] = useState(stages.find((s) => s.kind === 'open')?.id ?? stages[0]?.id ?? '')

  function move(dealId: string, toStageId: string) {
    setError(null)
    start(async () => {
      const res = await moveDeal(dealId, toStageId)
      if (isError(res)) setError(res.error)
      else router.refresh()
    })
  }

  function add() {
    if (!title.trim()) {
      setError('A deal needs a title.')
      return
    }
    setError(null)
    start(async () => {
      const res = await addDeal({ title, contactName: contact, value: value ? Number(value) : 0, stageId })
      if (isError(res)) {
        setError(res.error)
        return
      }
      setTitle('')
      setContact('')
      setValue('')
      setAdding(false)
      router.refresh()
    })
  }

  const drag = useDragDeal(move)
  const byStage = (id: string) => deals.filter((d) => d.stage_id === id)
  const stageOf = (dealId: string) => deals.find((d) => d.id === dealId)?.stage_id ?? null

  return (
    <div className="space-y-3">
      {error && (
        <Banner tone="critical" title="That didn’t go through">
          {error}
        </Banner>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-meta text-muted">Drag a deal to another stage, or use the arrows.</p>
        <Button type="button" size="sm" onClick={() => setAdding((v) => !v)}>
          <Plus className="h-4 w-4" /> Add a deal
        </Button>
      </div>

      {adding && (
        <div className="grid gap-2 rounded-card border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5">
          <Input aria-label="Deal" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Who or what, in a few words" className="lg:col-span-2" />
          <Input aria-label="Contact" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Contact (optional)" />
          <Input type="number" aria-label="Value" min={0} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Value $" />
          <Select value={stageId} onChange={(e) => setStageId(e.target.value)} aria-label="Stage">
            {stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <div className="sm:col-span-2 lg:col-span-5">
            <Button type="button" size="sm" disabled={pending} onClick={add}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add
            </Button>
          </div>
        </div>
      )}

      <div className="flex gap-3 overflow-x-auto pb-2">
        {stages.map((stage, idx) => {
          const items = byStage(stage.id)
          const prev = idx > 0 ? stages[idx - 1] : null
          const next = idx < stages.length - 1 ? stages[idx + 1] : null
          return (
            <div
              key={stage.id}
              {...drag.columnProps(stage.id, (dealId) => stageOf(dealId) === stage.id)}
              className={cn(
                'w-64 shrink-0 rounded-card border border-border bg-surface-elevated/40 p-3 transition-colors',
                drag.over === stage.id && 'border-primary bg-primary-bg/40',
              )}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className={`h-2 w-2 shrink-0 rounded-pill ${stageDotClass(stage.kind)}`} />
                  <p className="truncate text-body-sm font-semibold text-text">{stage.name}</p>
                  <span className="shrink-0 text-meta tabular-nums text-subtle">{items.length}</span>
                </div>
                <span className="shrink-0 text-meta font-medium tabular-nums text-muted">
                  {formatMoney(items.reduce((sum, d) => sum + (d.value || 0), 0))}
                </span>
              </div>
              <div className="space-y-2">
                {items.map((deal) => {
                  const who = deal.member?.display_name ?? deal.contact_name
                  return (
                    <div
                      key={deal.id}
                      {...drag.cardProps(deal.id, !pending)}
                      className={cn(
                        'cursor-grab rounded-card border border-border bg-surface p-3 lift-1 active:cursor-grabbing',
                        drag.dragging === deal.id && 'opacity-50',
                      )}
                    >
                      <p className="line-clamp-2 text-body-sm font-semibold text-text">{deal.title}</p>
                      {who && <p className="mt-0.5 truncate text-meta text-muted">{who}</p>}
                      <div className="mt-2 flex items-center justify-between gap-1">
                        <button
                          type="button"
                          disabled={!prev || pending}
                          onClick={() => prev && move(deal.id, prev.id)}
                          aria-label={prev ? `Move to ${prev.name}` : 'First stage'}
                          title={prev ? `Move to ${prev.name}` : 'First stage'}
                          className="rounded-md border border-border p-1 text-muted transition-colors hover:text-text disabled:opacity-30"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <span className="text-body-sm font-bold tabular-nums text-text">{formatMoney(deal.value, deal.currency)}</span>
                        <button
                          type="button"
                          disabled={!next || pending}
                          onClick={() => next && move(deal.id, next.id)}
                          aria-label={next ? `Move to ${next.name}` : 'Last stage'}
                          title={next ? `Move to ${next.name}` : 'Last stage'}
                          className="rounded-md border border-border p-1 text-muted transition-colors hover:text-text disabled:opacity-30"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )
                })}
                {items.length === 0 && (
                  <p className="rounded-card border border-dashed border-border px-3 py-6 text-center text-meta text-subtle">
                    Drop a deal here
                  </p>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
