'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, ClipboardList, Loader2 } from 'lucide-react'
import { Button, buttonClasses } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { isError, type ActionResult } from '@/lib/action-result'
import { loadClientPlan, openClientPlan, saveClientPlanRoles } from '@/app/(main)/admin/crm/client-plan-actions'
import type { ClientPlanState } from '@/lib/crm/client-plan-framework'
import type { ClientPlanRef } from '@/lib/crm/client-plan'
import { FRAMEWORK_ROLES, FRAMEWORK_ROLE_META, type FrameworkRole, type RoleHolders } from '@/lib/calendar/playbooks'

// THE CLIENT PLAN CARD on a pipeline deal (SCAN-1388, SCAN-1389). One card, two states: the deal
// has a Client Plan (open it) or it has none (start it). The Plan is an ordinary Plan in the deal's
// own Space, so its to-dos, holders and due dates already show in Work, Inbox and on the calendar.
//
// When the Space runs a framework ("New Frequency business"), the card names it and says who sits
// in each role. Starting the Plan writes the framework's to-dos, each to the person in its role.
//
// SELF-LOADING ON PURPOSE. It takes the deal id and nothing else, so the deal page mounts it with
// one line and the page's own data loading does not grow a column. Semantic tokens only.

type State = { status: 'loading' } | ({ status: 'ready' } & ClientPlanState)

/** The card's three doors, each taking the deal id. The Console's staff actions by default; a Space
 *  deal page hands in its own, bound to the Space slug and gated on managing it (SCAN-1407). */
export type ClientPlanActions = {
  load: (dealId: string) => Promise<ActionResult<ClientPlanState>>
  open: (dealId: string) => Promise<ActionResult<ClientPlanRef>>
  saveRoles: (dealId: string, roleHolders: unknown) => Promise<ActionResult<RoleHolders>>
}

const CONSOLE_ACTIONS: ClientPlanActions = { load: loadClientPlan, open: openClientPlan, saveRoles: saveClientPlanRoles }

const UNSET = ''

export function ClientPlanCard({ dealId, actions = CONSOLE_ACTIONS }: { dealId: string; actions?: ClientPlanActions }) {
  const router = useRouter()
  const [state, setState] = useState<State>({ status: 'loading' })
  const [holders, setHolders] = useState<RoleHolders>({})
  const [pending, start] = useTransition()
  const [savingRoles, startRoles] = useTransition()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    actions
      .load(dealId)
      .then((res) => {
        if (!live) return
        const next: ClientPlanState = isError(res) ? { plan: null, framework: null } : res.data
        setState({ status: 'ready', ...next })
        setHolders(next.framework?.roleHolders ?? {})
      })
      .catch(() => {
        if (live) setState({ status: 'ready', plan: null, framework: null })
      })
    return () => {
      live = false
    }
  }, [dealId, actions])

  const ready = state.status === 'ready' ? state : null
  const plan = ready?.plan ?? null
  const framework = ready?.framework ?? null

  function startPlan() {
    setError(null)
    start(async () => {
      const res = await actions.open(dealId)
      if (isError(res)) {
        setError(res.error)
        return
      }
      setState({ status: 'ready', plan: res.data, framework })
      router.push(res.data.href)
    })
  }

  function setRole(role: FrameworkRole, profileId: string) {
    const next: RoleHolders = { ...holders }
    if (profileId === UNSET) delete next[role]
    else next[role] = profileId
    setHolders(next)
    setError(null)
    startRoles(async () => {
      const res = await actions.saveRoles(dealId, next)
      if (isError(res)) {
        setError(res.error)
        return
      }
      setHolders(res.data)
    })
  }

  return (
    <div className="rounded-card border border-border bg-surface p-5 lift-1">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-body-sm font-bold text-text">
            <ClipboardList className="h-4 w-4 text-subtle" aria-hidden /> Client Plan
          </p>
          <p className="mt-1 text-body-sm text-muted">
            {!ready
              ? 'Checking for a Plan.'
              : plan
                ? plan.title
                : framework
                  ? `Start a Plan for this client from the ${framework.title} framework. Its ${framework.stepCount} to-dos each get a holder and a due date, and show up in Work and on the calendar.`
                  : 'Start a Plan for this client. Its to-dos get a holder and a due date, and show up in Work and on the calendar.'}
          </p>
        </div>
        {!ready ? (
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

      {framework && (
        <div className="mt-4 border-t border-border pt-4">
          <p className="eyebrow text-subtle">{framework.title}: who does what</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            {FRAMEWORK_ROLES.map((role) => {
              const meta = FRAMEWORK_ROLE_META[role]
              const count = framework.stepsByRole[role] ?? 0
              const id = `client-plan-role-${role}`
              return (
                <div key={role} className="min-w-0">
                  <label htmlFor={id} className="block text-body-sm font-semibold text-text">
                    {meta.label}
                  </label>
                  <Select
                    id={id}
                    value={holders[role] ?? UNSET}
                    disabled={savingRoles}
                    onChange={(e) => setRole(role, e.target.value)}
                    className="mt-1 w-full"
                  >
                    <option value={UNSET}>Whoever holds the deal</option>
                    {framework.people.map((p) => (
                      <option key={p.profileId} value={p.profileId}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                  <p className="mt-1 text-meta text-subtle">
                    {meta.blurb} {count} {count === 1 ? 'to-do' : 'to-dos'}.
                  </p>
                </div>
              )
            })}
          </div>
          <p className="mt-2 text-meta text-subtle">
            {plan
              ? 'A change here applies to the next client. This Plan keeps the holders it has.'
              : 'Saved as you choose. The same people are used for every new client until you change them.'}
          </p>
        </div>
      )}

      {error && <p className="mt-2 text-body-sm text-danger" role="alert">{error}</p>}
    </div>
  )
}
