'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { CalendarPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { LocalTime } from '@/components/spaces/email/local-time'
import type { ActionResult } from '@/lib/action-result'
import type { FollowUpReview } from '@/lib/crm/space-conversation-follow-up'
import { conversationPath } from '@/lib/crm/follow-up-source'
import type { RelatedThread } from '@/lib/crm/relay-history'
import type { ThreadContext } from '@/lib/crm/thread-context'

type Agent = { id: string; name: string }
type Save = { dealId: string | null; days: number; assigneeId?: string; previousId?: string | null }

export function SpaceConversationFollowUp({
  deals, slug, saveAction, agents = [], viewer, tasks, completeAction, context, history, recommendation,
}: {
  deals: { id: string; title: string }[] | null
  slug: string
  viewer?: string
  agents?: Agent[]
  tasks?: FollowUpReview[] | null
  context?: ThreadContext | null
  history?: RelatedThread[] | null
  recommendation?: string
  saveAction: (input: Save) => Promise<ActionResult<{ existing: boolean }>>
  completeAction?: (input: { taskId: string; updatedAt: string }) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [days, setDays] = useState(2)
  const [deal, setDeal] = useState('')
  const [owner, setOwner] = useState('')
  const [pending, start] = useTransition()
  const [result, setResult] = useState<ActionResult<{ existing: boolean }> | null>(null)
  const [finished, setFinished] = useState<ActionResult | null>(null)
  const team = agents.filter(a => a.id !== viewer)
  const open = (tasks ?? []).filter(t => t.status !== 'done')
  const previous = tasks?.find(t => t.dealId === (deal || null))
  const active = open.find(t => t.dealId === (deal || null))
  const today = `/spaces/${slug}/settings/today`
  const dealLink = (id: string) => `/spaces/${slug}/crm/deals/${encodeURIComponent(id)}`

  function save() {
    if (pending || active || tasks === null) return
    setResult(null)
    setFinished(null)
    start(async () => {
      try {
        const response = await saveAction({
          dealId: deal || null, days,
          ...(owner ? { assigneeId: owner } : {}),
          ...(tasks ? { previousId: previous?.id ?? null } : {}),
        })
        setResult(response)
        if ('data' in response) router.refresh()
      } catch {
        setResult({ error: 'We could not confirm the follow-up. Check Today or try again.' })
      }
    })
  }

  function complete(task: FollowUpReview) {
    if (!completeAction || pending) return
    setResult(null)
    setFinished(null)
    start(async () => {
      try {
        const response = await completeAction({ taskId: task.id, updatedAt: task.updatedAt })
        setFinished(response)
        if ('data' in response) router.refresh()
      } catch {
        setFinished({ error: 'Could not confirm completion. Refresh to check the task.' })
      }
    })
  }

  return (
    <details data-follow-up className="max-h-80 shrink-0 overflow-y-auto border-b border-border px-3 py-2 text-meta">
      <summary className="cursor-pointer font-semibold text-primary-strong">
        <CalendarPlus aria-hidden className="mr-1 inline size-4" />Follow up
        {open.length > 0 && <span className="ml-2 text-muted">{open.length} active</span>}
      </summary>
      {recommendation && <p className="mt-2 font-medium">{recommendation}</p>}
      {history === null && <p role="status">Related conversations unavailable.</p>}
      {!!history?.length && (
        <details className="mt-2 space-y-1">
          <summary className="cursor-pointer text-primary-strong">Other conversations with this contact</summary>
          {history.map(item => (
            <p key={item.id} className="break-words text-muted">
              <Link className="underline" href={conversationPath(slug, item.id)}>{item.subject}</Link>
              {' · '}{item.channel.replaceAll('_', ' ')}{' · '}<LocalTime iso={item.at} />
            </p>
          ))}
        </details>
      )}
      {context && (
        <div className="mt-2 space-y-1 text-muted">
          <p>{context.consent}</p>
          {context.campaigns === null && <p role="status">Campaign history unavailable.</p>}
          {context.campaigns?.map(c => (
            <p key={c.id}>
              {c.related ? 'Linked campaign' : 'Recent send'} ·{' '}
              <Link href={`/spaces/${slug}/settings/email#campaign-${c.id}`} className="underline">{c.subject}</Link>
              {' · '}<LocalTime iso={c.at} />
            </p>
          ))}
        </div>
      )}
      {tasks === null && <p className="mt-2" role="alert">Could not check existing follow-ups. Refresh or <Link href={today} className="underline">open Today</Link>.</p>}
      {open.map(t => (
        <div key={t.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-control bg-surface-elevated p-2">
          <div className="min-w-0">
            <p className="text-text">
              {t.assigneeId === viewer ? 'You' : agents.find(a => a.id === t.assigneeId)?.name ?? 'Team'}
              {t.dueAt && <> · Due <LocalTime iso={t.dueAt} /></>}
              {t.status === 'snoozed' && ' · Snoozed'}
            </p>
            {t.dealId ? <Link className="underline" href={dealLink(t.dealId)}>{deals?.find(d => d.id === t.dealId)?.title ?? 'Open deal'}</Link> : <Link className="underline" href={today}>Open Today</Link>}
          </div>
          {t.assigneeId === viewer && t.status !== 'snoozed' && completeAction && (
            <Button size="xs" variant="secondary" type="button" disabled={pending} onClick={() => complete(t)}>Mark done</Button>
          )}
        </div>
      ))}
      {finished && ('error' in finished ? <p role="alert">{finished.error}</p> : <p role="status">Follow-up completed.</p>)}
      {result && 'data' in result ? (
        <p className="mt-2" role="status">
          {result.data.existing ? 'Already assigned.' : 'Follow-up added.'}{' '}
          <Link className="underline" href={today}>Open Today</Link>
          {deal && <> · <Link className="underline" href={dealLink(deal)}>Open deal</Link></>}
          <button className="ml-2 underline" type="button" onClick={() => setResult(null)}>Review</button>
        </p>
      ) : tasks !== null && (
        <div className="mt-2 space-y-2">
          {!active && <p className="text-muted">Add an internal to-do linked to this thread. No message will be sent.</p>}
          {deals === null && <p role="alert">Deals could not load. Refresh to try again or save to the contact only.</p>}
          <div className="flex flex-wrap items-center gap-2">
            {deals && deals.length > 0 && (
              <Select aria-label="Link to deal" value={deal} onChange={e => { setResult(null); setDeal(e.target.value) }} disabled={pending}>
                <option value="">Contact only</option>
                {deals.map(d => <option key={d.id} value={d.id}>{d.title}</option>)}
              </Select>
            )}
            {!active && <>
              {team.length > 0 && <Select aria-label="Assign follow-up to" value={owner} onChange={e => setOwner(e.target.value)} disabled={pending}>
                <option value="">Assign to me</option>
                {team.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>}
              <Select aria-label="Follow up in" value={String(days)} onChange={e => setDays(Number(e.target.value))} disabled={pending}>
                <option value="1">In 1 day</option>
                <option value="2">In 2 days</option>
                <option value="7">In 1 week</option>
              </Select>
              <Button size="xs" type="button" disabled={pending} onClick={save}>{pending ? 'Saving…' : 'Save follow-up'}</Button>
            </>}
          </div>
          {result && 'error' in result && <p className="text-danger" role="alert">{result.error} <Link className="underline" href={today}>Open Today</Link></p>}
        </div>
      )}
    </details>
  )
}
