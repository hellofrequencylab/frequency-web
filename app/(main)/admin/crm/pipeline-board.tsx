'use client'

import { useState, useTransition, type ReactNode } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { Loader2, Plus, ChevronLeft, ChevronRight, CalendarClock, Pencil } from 'lucide-react'
import { createDeal, moveDeal } from './actions'
import { isError } from '@/lib/action-result'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { formatMoney, type CrmStage, type CrmDeal, type PersonLite } from '@/lib/crm/pipeline-core'
import { PIPELINE_LANES, laneMeta, type PipelineLane } from '@/lib/crm/stage-templates'
import { getInitials } from '@/lib/utils'
import { avatarSrc, avatarFocusStyle } from '@/lib/images/avatar-focus'
import { Button } from '@/components/ui/button'
import { Banner } from '@/components/admin/status'
import { chipClasses } from '@/components/ui/chip'
import { useDragDeal } from '@/components/crm/use-drag-deal'
import { cn } from '@/lib/utils'

type LaneFilter = PipelineLane | 'all'

export function PipelineBoard({ stages, deals }: { stages: CrmStage[]; deals: CrmDeal[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  // Which lane the board is showing. 'all' shows both motions; a lane id (a crm_deals.source value)
  // narrows to that motion's cards. The stage columns are shared, so the filter only hides cards.
  const [lane, setLane] = useState<LaneFilter>('all')

  // new-card form. `newLane` pre-tags the card's source so it lands in the right lane on create.
  const [title, setTitle] = useState('')
  const [contact, setContact] = useState('')
  const [value, setValue] = useState('')
  const [stageId, setStageId] = useState(stages[0]?.id ?? '')
  const [close, setClose] = useState('')
  const [newLane, setNewLane] = useState<PipelineLane>('upsell_business')

  function run(fn: () => Promise<string | null>, after?: () => void) {
    setError(null)
    start(async () => {
      const err = await fn()
      if (err) {
        setError(err)
        return
      }
      after?.()
      router.refresh()
    })
  }

  function submitNew() {
    if (!title.trim()) {
      setError('A deal needs a title.')
      return
    }
    run(
      async () => {
        const res = await createDeal({
          title,
          contactName: contact,
          value: value ? Number(value) : 0,
          stageId,
          expectedCloseDate: close || null,
          source: newLane,
        })
        return isError(res) ? res.error : null
      },
      () => {
        setTitle('')
        setContact('')
        setValue('')
        setClose('')
        setAdding(false)
      },
    )
  }

  // Cards for the current lane view: 'all' shows everything, a lane id narrows by crm_deals.source.
  const shown = lane === 'all' ? deals : deals.filter((d) => d.source === lane)
  const byStage = (id: string) => shown.filter((d) => d.stage_id === id)
  const stageValue = (id: string) => byStage(id).reduce((s, d) => s + (d.value || 0), 0)
  const field = 'px-2.5 py-1.5'

  const moveTo = (dealId: string, sid: string) =>
    run(async () => {
      const res = await moveDeal(dealId, sid)
      return isError(res) ? res.error : null
    })
  // Drag a card onto another stage (SCAN-1390). The arrows on each card stay for touch and keyboard.
  const drag = useDragDeal(moveTo)
  const stageOf = (dealId: string) => deals.find((d) => d.id === dealId)?.stage_id ?? null

  return (
    <div className="space-y-4">
      {error && (
        <Banner tone="critical" title="That didn’t go through">
          {error}
        </Banner>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Lane filter: All / Business upsell / Donations. Narrows the board to one motion. */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by lane">
          <LaneTab active={lane === 'all'} onClick={() => setLane('all')}>
            All
          </LaneTab>
          {PIPELINE_LANES.map((l) => (
            <LaneTab key={l.id} active={lane === l.id} onClick={() => setLane(l.id)}>
              {l.label}
            </LaneTab>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <p className="text-body-sm text-muted">
            {shown.length} deal{shown.length === 1 ? '' : 's'} across {stages.length} stages
          </p>
          <Button type="button" size="sm" onClick={() => setAdding((v) => !v)}>
            <Plus className="h-4 w-4" /> Quick add
          </Button>
        </div>
      </div>

      {adding && (
        <div className="grid gap-2 rounded-card border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6">
          <Select
            value={newLane}
            onChange={(e) => setNewLane(e.target.value as PipelineLane)}
            aria-label="Lane"
          >
            {PIPELINE_LANES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.cta}
              </option>
            ))}
          </Select>
          <Input aria-label="Who" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Who, in a few words" className={`lg:col-span-2 ${field}`} />
          <Input aria-label="Contact" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Contact (optional)" className={field} />
          <Input
            type="number"
            aria-label="Value"
            min={0}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Value $"
            className={field}
          />
          <Select value={stageId} onChange={(e) => setStageId(e.target.value)} aria-label="Stage">
            {stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-6">
            <Input type="date" aria-label="Expected close" value={close} onChange={(e) => setClose(e.target.value)} className={`min-w-0 flex-1 ${field}`} title="Expected close" />
            <Button type="button" size="sm" disabled={pending} onClick={submitNew} className="shrink-0">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add
            </Button>
          </div>
        </div>
      )}

      {/* Board — horizontally scrolling stage columns */}
      <div className="flex gap-3 overflow-x-auto pb-2">
        {stages.map((stage) => {
          const items = byStage(stage.id)
          return (
            <div
              key={stage.id}
              {...drag.columnProps(stage.id, (dealId) => stageOf(dealId) === stage.id)}
              className={cn(
                'w-72 shrink-0 rounded-card border border-border bg-surface-elevated/40 p-3 transition-colors',
                drag.over === stage.id && 'border-primary bg-primary-bg/40',
              )}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className={`h-2 w-2 shrink-0 rounded-pill ${stage.kind === 'won' ? 'bg-success' : stage.kind === 'lost' ? 'bg-danger' : 'bg-primary'}`} />
                  <p className="truncate text-body-sm font-semibold text-text">{stage.name}</p>
                  <span className="shrink-0 text-meta tabular-nums text-subtle">{items.length}</span>
                </div>
                <span className="shrink-0 text-meta font-medium tabular-nums text-muted">{formatMoney(stageValue(stage.id))}</span>
              </div>
              <div className="space-y-2">
                {items.map((deal) => (
                  <div
                    key={deal.id}
                    {...drag.cardProps(deal.id, !pending)}
                    className={cn('cursor-grab active:cursor-grabbing', drag.dragging === deal.id && 'opacity-50')}
                  >
                    <DealCard deal={deal} stages={stages} pending={pending} onMove={(sid) => moveTo(deal.id, sid)} />
                  </div>
                ))}
                {items.length === 0 && (
                  <p className="rounded-card border border-dashed border-border px-3 py-6 text-center text-meta text-subtle">Nothing here yet</p>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function LaneTab({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={chipClasses(Boolean(active))}
    >
      {children}
    </button>
  )
}

function Avatar({ person }: { person: PersonLite }) {
  return person.avatar_url ? (
    <Image src={avatarSrc(person.avatar_url)} alt={person.display_name} width={20} height={20} className="h-5 w-5 rounded-pill object-cover" style={avatarFocusStyle(person.avatar_url)} />
  ) : (
    <span className="flex h-5 w-5 items-center justify-center rounded-pill bg-primary-bg text-2xs font-semibold text-primary-strong select-none">
      {getInitials(person.display_name)}
    </span>
  )
}

function DealCard({
  deal,
  stages,
  pending,
  onMove,
}: {
  deal: CrmDeal
  stages: CrmStage[]
  pending: boolean
  onMove: (stageId: string) => void
}) {
  const idx = stages.findIndex((s) => s.id === deal.stage_id)
  const prev = idx > 0 ? stages[idx - 1] : null
  const next = idx >= 0 && idx < stages.length - 1 ? stages[idx + 1] : null
  const who = deal.member?.display_name ?? deal.contact_name
  const lane = laneMeta(deal.source)

  return (
    <div className="rounded-card border border-border bg-surface p-3 lift-1">
      <div className="flex items-start justify-between gap-1">
        <Link href={`/admin/crm/pipeline/${deal.id}`} className="block min-w-0 flex-1">
          <p className="line-clamp-2 text-body-sm font-semibold text-text hover:underline">{deal.title}</p>
        </Link>
        <Link
          href={`/admin/crm/pipeline/${deal.id}/edit`}
          aria-label="Edit deal"
          className="shrink-0 rounded p-1 text-subtle transition-colors hover:bg-surface-elevated hover:text-text"
        >
          <Pencil className="h-3.5 w-3.5" />
        </Link>
      </div>
      {lane && (
        <span className="mt-1 inline-block rounded-pill bg-surface-elevated px-2 py-0.5 text-2xs font-semibold text-muted">
          {lane.label}
        </span>
      )}
      {deal.veraHolds && (
        <span className="ml-1 mt-1 inline-block rounded-pill bg-primary-bg px-2 py-0.5 text-2xs font-semibold text-primary-strong">
          Vera drafting
        </span>
      )}
      {who && <p className="mt-0.5 truncate text-meta text-muted">{who}</p>}
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-body-sm font-bold tabular-nums text-text">{formatMoney(deal.value, deal.currency)}</span>
        {deal.owner && <Avatar person={deal.owner} />}
      </div>
      {deal.expected_close_date && (
        <p className="mt-1 flex items-center gap-1 text-meta text-subtle">
          <CalendarClock className="h-3 w-3" />
          {new Date(deal.expected_close_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
        </p>
      )}
      <div className="mt-2 flex items-center justify-between gap-1">
        <button
          type="button"
          disabled={!prev || pending}
          onClick={() => prev && onMove(prev.id)}
          title={prev ? `Move to ${prev.name}` : 'First stage'}
          className="rounded-md border border-border p-1 text-muted transition-colors hover:text-text disabled:opacity-30"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <span className="truncate text-2xs font-semibold uppercase tracking-wide text-muted">{stages[idx]?.name ?? '–'}</span>
        <button
          type="button"
          disabled={!next || pending}
          onClick={() => next && onMove(next.id)}
          title={next ? `Move to ${next.name}` : 'Last stage'}
          className="rounded-md border border-border p-1 text-muted transition-colors hover:text-text disabled:opacity-30"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}
