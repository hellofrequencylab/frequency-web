'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { Input } from '@/components/ui/field'
import { useRouter } from 'next/navigation'
import { isError } from '@/lib/action-result'
import { OldPlanError, amountText, importPlan, limits, measures, planStorageKey, quote, type Plan } from '@/lib/apps/plan-preview'
import { calculatorPath } from '@/lib/apps/local-pricing'
import { formatPriceCents } from '@/lib/commerce/types'
import { formatDateMedium } from '@/lib/format-date'
import type { PlanMixChangeQuote, PlanMixState } from '@/lib/billing/space-plan-mix-change'
import { applySpacePlanMixChangeAction, quoteSpacePlanMixChangeAction } from './actions'

// CHANGE A PLAN MIX (client). Shown only to an owner whose Space already pays for a mix, and only while
// plan mixes are on sale. The new mix comes from the plan builder's saved estimate (this browser, or its exported file); the
// server re-checks it and prices it again. Nothing changes until the owner confirms the quote.

const cadence = (interval: 'month' | 'year') => (interval === 'year' ? 'a year' : 'a month')
const button =
  'rounded-control border border-border px-4 py-3 text-body-sm font-semibold text-text transition-colors hover:bg-surface-elevated disabled:opacity-60'

export function PlanMixChange({ slug, mix }: { slug: string; mix: PlanMixState }) {
  const router = useRouter()
  const [offer, setOffer] = useState<{ plan: Plan; quote: PlanMixChangeQuote } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function price(file?: File) {
    setError(null)
    setDone(null)
    start(async () => {
      let plan: Plan
      try {
        plan = importPlan(file ? await file.text() : sessionStorage.getItem(planStorageKey) ?? '')
      } catch (error) {
        setError(
          error instanceof OldPlanError ? error.message : file
            ? 'That file is not a saved Frequency plan. Save one from the plan builder and choose it here.'
            : 'We could not find a saved mix in this browser. Choose one in the plan builder, then come back here.',
        )
        return
      }
      const res = await quoteSpacePlanMixChangeAction(slug, plan)
      if (isError(res)) setError(res.error)
      else setOffer({ plan, quote: res.data })
    })
  }

  function apply(plan: Plan) {
    setError(null)
    start(async () => {
      const res = await applySpacePlanMixChangeAction(slug, plan)
      setOffer(null)
      if (isError(res)) return setError(res.error)
      setDone(
        res.data.when === 'keep'
          ? 'You are keeping your current mix.'
          : res.data.when === 'now'
            ? 'Your new mix is paid for. Your new limits show here within a few minutes.'
            : `Your new mix starts on ${formatDateMedium(new Date(res.data.startsAt!))}. You keep everything you have until then.`,
      )
      router.refresh()
    })
  }

  const now = limits(mix.current)
  const next = offer && limits(offer.plan)
  const changes = next ? measures.filter((m) => next[m.key] !== now[m.key]) : []

  return (
    <section aria-label="Your plan mix" className="rounded-card border border-border bg-surface p-5 lift-1">
      <h2 className="text-body font-bold text-text">Your plan mix</h2>
      <p className="mt-1 text-body-sm text-muted">
        You pay {formatPriceCents(quote(mix.current).invoice * 100)} {cadence(mix.interval)}. Adding to your mix starts
        now. A smaller mix starts at the end of the period you paid for.
      </p>

      {mix.pending && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="text-body-sm text-text">
            A smaller mix, {formatPriceCents(quote(mix.pending.plan).invoice * 100)}{' '}
            {cadence(mix.pending.plan.annual ? 'year' : 'month')}, starts on {formatDateMedium(new Date(mix.pending.startsAt))}.
          </p>
          <button type="button" className={button} disabled={pending} onClick={() => apply(mix.current)}>
            Keep my current mix
          </button>
        </div>
      )}

      {offer ? (
        <div className="mt-4">
          <p className="text-body-sm font-semibold text-text">
            {formatPriceCents(offer.quote.recurringCents)} {cadence(offer.quote.interval)}.{' '}
            {offer.quote.when === 'now'
              ? `${formatPriceCents(offer.quote.dueNowCents)} is charged now for the rest of this period.`
              : offer.quote.when === 'keep'
                ? 'This is the mix you have now. The smaller one will not start.'
                : `Starts on ${formatDateMedium(new Date(offer.quote.startsAt!))}. Nothing is charged today.`}
          </p>
          {changes.length > 0 && (
            <dl className="mt-3 grid gap-x-10 gap-y-2 text-body-sm sm:grid-cols-2">
              {changes.map((m) => (
                <div key={m.key} className="flex justify-between gap-3">
                  <dt className="text-muted">{m.label}</dt>
                  <dd className="font-medium text-text">{amountText(now[m.key])} to {amountText(next![m.key])}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className={button} disabled={pending} onClick={() => apply(offer.plan)}>
              {pending ? 'Changing your mix' : 'Confirm this mix'}
            </button>
            <button type="button" className={button} disabled={pending} onClick={() => setOffer(null)}>
              Not now
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <button type="button" className={button} disabled={pending} onClick={() => price()}>
            {pending ? 'Checking the price' : 'Price my saved mix'}
          </button>
          <label className="text-body-sm text-muted">
            Or use a saved plan file{' '}
            <Input
              type="file"
              accept="application/json,.json"
              disabled={pending}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) price(file)
              }}
            />
          </label>
          <Link href={calculatorPath} className="text-body-sm font-semibold text-primary-strong underline">
            Open the plan builder
          </Link>
        </div>
      )}

      {done && <p className="mt-3 text-body-sm text-text" role="status">{done}</p>}
      {error && <p className="mt-3 text-body-sm font-medium text-danger" role="alert">{error}</p>}
    </section>
  )
}
