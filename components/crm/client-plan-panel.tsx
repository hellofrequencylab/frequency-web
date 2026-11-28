'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, ClipboardList, Loader2 } from 'lucide-react'
import { Button, buttonClasses } from '@/components/ui/button'
import { isError } from '@/lib/action-result'
import { loadClientPlan, openClientPlan } from '@/app/(main)/admin/crm/client-plan-actions'
import type { ClientPlanRef } from '@/lib/crm/client-plan'

// THE CLIENT PLAN CARD on a pipeline deal (SCAN-1388). One card, two states: the deal has a Client
// Plan (open it) or it has none (start it). The Plan is an ordinary Plan in the deal's own Space,
// so its to-dos, holders and due dates already show in Work, Inbox and on the calendar.
//
// SELF-LOADING ON PURPOSE. It takes the deal id and nothing else, so the deal page mounts it with
// one line and the page's own data loading does not grow a column. Semantic tokens only.

type State = { status: 'loading' } | { status: 'ready'; plan: ClientPlanRef | null }

export function ClientPlanCard({ dealId }: { dealId: string }) {
  const router = useRouter()
  const [state, setState] = useState<State>({ status: 'loading' })
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    loadClientPlan(dealId)
      .then((res) => {
        if (live) setState({ status: 'ready', plan: isError(res) ? null : res.data })
      })
      .catch(() => {
        if (live) setState({ status: 'ready', plan: null })
      })
    return () => {
      live = false
    }
  }, [dealId])

  function startPlan() {
    setError(null)
    start(async () => {
      const res = await openClientPlan(dealId)
      if (isError(res)) {
        setError(res.error)
        return
      }
      setState({ status: 'ready', plan: res.data })
      router.push(res.data.href)
    })
  }

  const plan = state.status === 'ready' ? state.plan : null

  return (
    <div className="rounded-card border border-border bg-surface p-5 lift-1">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-body-sm font-bold text-text">
            <ClipboardList className="h-4 w-4 text-subtle" aria-hidden /> Client Plan
          </p>
          <p className="mt-1 text-body-sm text-muted">
            {state.status === 'loading'
              ? 'Checking for a Plan.'
              : plan
                ? plan.title
                : 'Start a Plan for this client. Its to-dos get a holder and a due date, and show up in Work and on the calendar.'}
          </p>
        </div>
        {state.status === 'loading' ? (
          <Loader2 className="h-4 w-4 animate-spin text-subtle" aria-label="Loading" />
        ) : plan ? (
          <Link href={plan.href} className={buttonClasses('secondary', 'sm')}>
            Open the Plan <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        ) : (
          <Button type="button" size="sm" disabled={pending} onClick={startPlan}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ClipboardList className="h-4 w-4" aria-hidden />} Start a Client Plan
          </Button>
        )}
      </div>
      {error && <p className="mt-2 text-body-sm text-danger" role="alert">{error}</p>}
    </div>
  )
}
