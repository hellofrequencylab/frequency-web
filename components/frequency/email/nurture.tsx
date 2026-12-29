'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { askConfirm } from '@/lib/ui/ask'
import type { ActionResult } from '@/lib/action-result'
import { addStep, deleteStep, toggleSequence, updateStep } from '@/app/(main)/admin/marketing/nurture/actions'
import { waitLabel } from '@/lib/spaces/sequence-flow'
import { emailStepWriteHref } from '@/lib/spaces/email-app-core'
import { NURTURE_ID_PREFIX, type NurtureView } from '@/lib/spaces/email-nurture-core'
import { SEQUENCE_STATUS_WORD, type SequenceStatus } from '@/lib/spaces/email-sequences-core'
import { Icon } from './icons'
import { KitInput } from './kit-field'

// ONE FREQUENCY SUBSCRIBER SERIES (EMAIL-203, drawn like canvas D6 "Sequence"). Frequency's own timed emails for people
// who sign up as a persona or confirm on /subscribe, shown in the root Space's Email app with the same frame, cards and
// side panel as a Space sequence. Each email opens in the one writer. Every write is an existing nurture action
// (marketing gate on the server); who gets it, consent and the unsubscribe are the nurture runner's, unchanged.

const PILL: Record<SequenceStatus, string> = { on: 'st on', paused: 'st plan', draft: 'st' }

export function NurtureScreen({ slug, view, readOnly }: { slug: string; view: NurtureView; readOnly: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [picked, setPicked] = useState<string | null>(view.steps[0]?.id ?? null)
  const step = view.steps.find((s) => s.id === picked) ?? null
  const [days, setDays] = useState(step ? String(Math.round(step.delayHours / 24)) : '0')
  const disabled = readOnly || pending
  const back = `/spaces/${slug}/email/sequences`
  const appId = `${NURTURE_ID_PREFIX}${view.id}`

  const run = (fn: () => Promise<ActionResult<unknown>>, done?: string) => {
    setError(null)
    setNote(null)
    start(async () => {
      const res = await fn()
      if ('error' in res) {
        setError(res.error)
        return
      }
      if (done) setNote(done)
      router.refresh()
    })
  }

  const pick = (id: string) => {
    const s = view.steps.find((x) => x.id === id)
    setPicked(id)
    setDays(s ? String(Math.round(s.delayHours / 24)) : '0')
    setError(null)
    setNote(null)
  }

  const saveWait = () => {
    if (!step) return
    const d = Math.max(0, Math.min(365, Number.parseInt(days, 10) || 0))
    run(() => updateStep(step.id, { delayHours: d * 24, subject: step.subject, body: step.body || step.subject }), 'Saved.')
  }

  const addEmail = () => run(() => addStep(view.id, { delayHours: 48, subject: 'A new email', body: 'Hi,' }), 'Email added. Open it in the editor to write it.')

  const remove = async () => {
    if (!step) return
    const yes = await askConfirm(`Delete "${step.subject}" from this series? People waiting for it move to the next email.`, { yes: 'Delete email', no: 'Keep it', danger: true })
    if (yes) run(() => deleteStep(step.id), 'Deleted.')
  }

  const toggle = () => run(() => toggleSequence(view.id, !view.enabled), view.enabled ? 'Paused. People keep their place.' : 'On. It starts with the next person.')

  const cards = (
    <div className="v em-sqflow">
      <div className="card f em-sqcard">
        <span className="ic on"><Icon name="calendar" /></span>
        <span className="g"><span className="t1 em-blk2">{view.who}</span><span className="t2">Starts the series</span></span>
      </div>
      {view.steps.map((s, i) => (
        <div key={s.id} className="v">
          <div className="em-sqjoint"><span className="em-sqline" /></div>
          <div className="card f em-sqcard">
            <span className="ic"><Icon name="clock" /></span>
            <span className="g"><span className="t1 em-blk2">{waitLabel(s.delayHours)}</span><span className="t2">{i === 0 ? 'Counted from when they start' : 'Counted from the email before'}</span></span>
          </div>
          <div className="em-sqjoint"><span className="em-sqline" /></div>
          <button type="button" className={picked === s.id ? 'card f em-sqcard em-sqpick' : 'card f em-sqcard'} aria-pressed={picked === s.id} onClick={() => pick(s.id)}>
            <span className="ic"><Icon name="mail" /></span>
            <span className="g"><span className="t1 em-blk2">{i + 1}. {s.subject || 'No subject yet'}</span><span className="t2">{s.enabled ? (s.designed ? 'Designed in the editor' : 'Plain words') : 'Switched off'}</span></span>
          </button>
        </div>
      ))}
      <div className="em-sqjoint">
        <span className="em-sqline" />
        {!readOnly && <button className="ib em-sqadd" type="button" aria-label="Add an email" onClick={addEmail} disabled={disabled}><Icon name="plus" /></button>}
      </div>
      <div className="card f em-sqcard">
        <span className="ic"><Icon name="stop" /></span>
        <span className="g"><span className="t1 em-blk2">Stop when they unsubscribe or bounce</span><span className="t2">Applies to every email</span></span>
      </div>
    </div>
  )

  const panel = step ? (
    <div className="v em-sqside">
      <div className="v em-g6">
        <span className="t2">Email {view.steps.findIndex((s) => s.id === step.id) + 1}</span>
        <h2 className="h2">{step.subject || 'No subject yet'}</h2>
      </div>
      <Link className="btn ink" href={emailStepWriteHref(slug, appId, step.id)}><Icon name="pencil" />{readOnly ? 'See it in the editor' : 'Open in the editor'}</Link>
      <label className="v em-g8">
        <span className="lab">Wait before it, in days</span>
        <KitInput className="in em-sqdays" type="number" min={0} max={365} value={days} readOnly={readOnly} onChange={(e) => setDays(e.target.value)} />
        <span className="t2">{waitLabel((Number.parseInt(days, 10) || 0) * 24)}</span>
      </label>
      {!readOnly && (
        <div className="f w">
          <button className="btn" type="button" onClick={saveWait} disabled={disabled}>Save the wait</button>
          <button className="btn txt" type="button" onClick={() => void remove()} disabled={disabled}><Icon name="trash" />Delete</button>
        </div>
      )}
      <p className="t2">Frequency sends these from its own address. Every one carries the unsubscribe link, and nobody who said no gets one.</p>
    </div>
  ) : (
    <div className="v em-sqside">
      <p className="t2">{view.steps.length ? 'Pick an email in the series to change it.' : 'This series has no emails yet.'}</p>
      {view.steps.length === 0 && !readOnly && <div className="f"><button className="btn ink" type="button" onClick={addEmail} disabled={disabled}><Icon name="plus" />Write the first email</button></div>}
    </div>
  )

  const flash = (error || note) && <p role={error ? 'alert' : 'status'} className={error ? 't2 em-rerr em-sqflash' : 't2 em-sqflash'}>{error ?? note}</p>
  const toggleBtn = !readOnly && (view.enabled
    ? <button className="btn" type="button" onClick={toggle} disabled={disabled}><Icon name="pause" />Pause</button>
    : <button className="btn ink" type="button" onClick={toggle} disabled={disabled || view.steps.length === 0}>Turn on</button>)
  const sub = `${view.steps.length} ${view.steps.length === 1 ? 'email' : 'emails'}, ${view.inIt} in it now, ${view.done} finished`

  return (
    <>
      <main className="g em-ed em-donly" aria-busy={pending}>
        <header className="edh">
          <Link className="ib" href={back} aria-label="Back to sequences"><Icon name="back" /></Link>
          <div className="g"><h1 className="t1 em-sqt">{view.name}</h1><span className="t2">{sub}</span></div>
          <span className={PILL[view.status]}>{SEQUENCE_STATUS_WORD[view.status]}</span>
          {toggleBtn}
        </header>
        <div className="f em-edrow">
          <div className="stage em-sqstage">
            {flash}
            {cards}
          </div>
          <aside className="side" aria-label={step ? 'The email you picked' : 'Series'}>{panel}</aside>
        </div>
      </main>
      <main className="ph em-ph em-ponly" aria-busy={pending}>
        <header className="bar">
          <Link className="ib t" href={back} aria-label="Back"><Icon name="back" /></Link>
          <div className="g"><h1 className="t1 cut em-pedt">{view.name}</h1><span className="t2 em-psaved">{sub}</span></div>
          {toggleBtn}
        </header>
        <div className="body em-sqpbody">
          {flash}
          {cards}
          {panel}
        </div>
      </main>
    </>
  )
}
