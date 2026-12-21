'use client'

import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { SectionHeader } from '@/components/ui/section-header'
import { manageOwnerFlow, type FlowPreview } from '@/lib/flowweb/app-actions'
import { publicPulseCount } from '@/lib/flowweb/connections'
import { RECIPES } from '@/lib/flowweb/recipes-catalog'
import { isRoutineId, routineTimes } from '@/lib/flowweb/routines-catalog'
import type { ScheduleCommand, ScheduleState } from '@/lib/flowweb/schedule-actions'
import { FlowConnections } from './connections'

const choices = RECIPES.map(item => ({ label: item.title, value: item.id }))
const wrap = 'flex flex-wrap items-center gap-2'

function Lines({ lines }: { lines: string[] }) {
  return <ul className="list-disc space-y-1 pl-5">{lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
}

type Props = { spaceId: string; schedules?: { actor: string; initial: ScheduleState | null } }

export function FlowWebApp({ spaceId, schedules }: Props) {
  const [snapshot, setSnapshot] = useState(schedules?.initial)
  const routines = snapshot?.routines
  const zone = snapshot?.zone
  const format = (date: string) => new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: zone,
  }).format(new Date(date))
  const [ai, setAi] = useState(false)
  const [flow, setFlow] = useState<typeof RECIPES[number]>(RECIPES[0])
  const [result, setResult] = useState<FlowPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const lock = useRef(false)
  const aiButton = useRef<HTMLButtonElement>(null)
  const picker = useRef<HTMLSelectElement>(null)
  const rule = routines?.find(r => r.id === flow.id)
  const active = routines?.filter(r => r.enabled).length ?? 0
  const timing = isRoutineId(flow.id) ? routineTimes[flow.id].label : null
  const source = result?.id === 'local-pulse' ? { ...result, lines: result.lines.slice(0, 2) } : null
  const hasCount = !!publicPulseCount(source)
  function choose(id: string) {
    const next = RECIPES.find(item => item.id === id)
    if (!next || lock.current) return
    if (flow.id !== id) setResult(null)
    setFlow(next)
    setError('')
    setNotice('')
    setAi(false)
  }
  async function preview(id: string = flow.id) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setNotice('')
    setError('')
    setResult(null)
    try {
      const response = await manageOwnerFlow(spaceId, { command: 'preview', id })
      if (!response.ok) {
        setSnapshot(null)
        setError(response.error)
        return
      }
      setResult(response.preview)
      setNotice('Preview ready.')
    } catch {
      setSnapshot(null)
      setError('Could not load the review. Refresh and try again.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  async function schedule(action: ScheduleCommand) {
    if (lock.current || !schedules) return
    lock.current = true
    setBusy(true)
    setNotice('')
    setError('')
    try {
      const { manageOwnerSchedule } = await import('@/lib/flowweb/schedule-actions')
      const response = await manageOwnerSchedule(spaceId, schedules.actor, action)
      if (!response.ok) {
        setSnapshot(null)
        setResult(null)
        setError(response.error)
        return
      }
      setSnapshot(response.state)
      setResult(null)
      setNotice(action.command === 'enable' ? 'Scheduled. Your next report will appear below.'
        : action.command === 'pause' ? 'Schedule paused.'
          : action.command === 'stop' ? 'All FlowWeb schedules paused.' : 'Schedules checked.')
    } catch {
      setSnapshot(null)
      setResult(null)
      setError('Could not confirm your schedules. Check again before retrying.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  async function copy() {
    if (!result) return
    try {
      await navigator.clipboard.writeText([result.title, ...result.lines].join('\n'))
      setNotice('Report copied.')
    } catch { setNotice('Select the report text and copy it on your device.') }
  }
  return (
    <section id="flowweb" aria-labelledby="flowweb-title" className="min-w-0 space-y-4 rounded-card border border-border p-4 text-body-sm text-text [overflow-wrap:anywhere]">
      <SectionHeader title="FlowWeb" id="flowweb-title" />
      <p className="text-muted">Review your Space in one click. Nothing gets sent or published. These checks use no AI credits.</p>
      <div className={wrap} role="group" aria-label="FlowWeb tools">
        <Button type="button" variant={!ai ? 'primarySoft' : 'ghost'} aria-pressed={!ai} onClick={() => setAi(false)}>Flows</Button>
        <Button ref={aiButton} type="button" variant={ai ? 'primarySoft' : 'ghost'} aria-pressed={ai} onClick={() => setAi(true)} disabled={busy}>AI connections</Button>
      </div>
      <div hidden={!ai}>
        {ai && <FlowConnections spaceId={spaceId} source={source} />}
        {!hasCount && <Button type="button" className="mt-3" variant="secondary" onClick={() => {
          choose('local-pulse')
          requestAnimationFrame(() => picker.current?.focus())
        }}>Go to Local pulse</Button>}
      </div>
      <div hidden={ai}>
        <div className="space-y-4" aria-busy={busy}>
          <Field label="What would you like to review?">
            <Select ref={picker} disabled={busy} value={flow.id} options={choices} onChange={e => choose(e.target.value)} />
          </Field>
          <div className="space-y-1">
            <p>{flow.description}</p>
            <p className="text-muted">Source · {flow.source}</p>
          </div>
          <Button type="button" disabled={busy} onClick={() => preview()}>
            {busy ? 'Working…' : result ? 'Refresh preview' : 'Preview flow'}
          </Button>
          {result && <div className="space-y-3 rounded-card border border-border p-4">
            <h3 className="text-body font-semibold">{flow.destination}</h3>
            <Lines lines={result.lines} />
            <div className={wrap}>
              <Button type="button" disabled={busy} variant="secondary" onClick={copy}>Copy report</Button>
              {hasCount && <Button type="button" disabled={busy} onClick={() => { setAi(true); aiButton.current?.focus() }}>Use my AI</Button>}
            </div>
            {timing && zone && routines && !rule?.enabled && <div className="space-y-2 border-t border-border pt-3">
              <p>{timing} ({zone}). Uses one automation slot. Only the latest report is kept here.</p>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => schedule({
                command: 'enable', zone, id: flow.id, revision: rule?.revision ?? null,
              })}>{rule ? 'Resume schedule' : 'Schedule this flow'}</Button>
            </div>}
          </div>}
          <p role="status" className="text-muted empty:hidden">{notice}</p>
          {error && <p role="alert">{error}</p>}
          {schedules && !routines && <div className="space-y-2">
            <p className="text-muted">Schedules are unavailable. You can still preview a flow.</p>
            <Button type="button" variant="secondary" disabled={busy} onClick={() => schedule({ command: 'status' })}>Check schedules</Button>
          </div>}
          {!!routines?.length && <div className="space-y-3 border-t border-border pt-4">
            <div className={wrap}>
              <h3 className="text-body font-semibold">Your schedules</h3>
              {active > 1 && <Button type="button" disabled={busy} variant="ghost" onClick={() => schedule({ command: 'stop' })}>Pause all flows</Button>}
            </div>
            {routines.map(r => <div key={r.id} className="space-y-2">
              <div className={wrap}>
                <strong>{RECIPES.find(item => item.id === r.id)?.title}</strong>
                <span className="text-muted">{!r.enabled ? 'Paused' : r.zone !== zone ? 'Time zone changed. Pause and preview to reschedule.' : 'Next review ' + format(r.due) + ' (' + zone + ')'}</span>
                <Button type="button" variant="secondary" disabled={busy} onClick={() => {
                  if (r.enabled) void schedule({ command: 'pause', id: r.id, revision: r.revision })
                  else { choose(r.id); void preview(r.id); picker.current?.focus() }
                }}>{r.enabled ? 'Pause' : 'Preview to resume'}</Button>
              </div>
              {r.issue && <p>{r.issue}</p>}
              {r.report && <details><summary className="cursor-pointer">Last report · {format(r.report.at)}</summary>
                <Lines lines={r.report.lines} /></details>}
            </div>)}
          </div>}
        </div>
      </div>
    </section>
  )
}
