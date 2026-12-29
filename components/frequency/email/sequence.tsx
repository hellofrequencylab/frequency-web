'use client'

import Link from 'next/link'
import { useId, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { askConfirm } from '@/lib/ui/ask'
import type { ActionResult } from '@/lib/action-result'
import {
  addSequenceCondition,
  addSequenceStep,
  deleteSequenceStep,
  sendSequenceStepTest,
  setSequenceConditionSkip,
  setSpaceSequenceEnabled,
  updateSequenceStep,
  updateSpaceSequenceSettings,
} from '@/lib/spaces/automation-actions'
import type { SpaceDripSequence } from '@/lib/spaces/automation-types'
import { waitLabel, type FlowItem } from '@/lib/spaces/sequence-flow'
import type { StepStat } from '@/lib/spaces/sequence-step-stats'
import { emailStepWriteHref } from '@/lib/spaces/email-app-core'
import { SEQUENCE_STATUS_WORD, sendsAsNote, sequenceSubline, stepLine, type SequenceStatus } from '@/lib/spaces/email-sequences-core'
import { Icon, type EmailIconName } from './icons'
import { KitInput, KitTextarea } from './kit-field'

// ONE SEQUENCE (EMAIL-194, canvas D6 "Sequence", "Each step with its results", "Paused", "Sent as a broadcast"; P7).
// Top to bottom: what starts it, each wait and email with what it brought, the RSVP check with its two ways, and
// the stop rules. The email you pick opens beside the flow (under it on a phone) with its words, its wait, Sends
// as, and how it is doing. Every write is an existing automation action (editor gate on the server; the runner's
// consent, caps, quiet hours, approvals and stop rules are unchanged).

const PILL: Record<SequenceStatus, string> = { on: 'st on', paused: 'st plan', draft: 'st' }

interface Draft {
  subject: string
  body: string
  days: string
}

export function SequenceScreen({
  spaceId,
  slug,
  sequence,
  flow,
  status,
  people,
  stats,
  from,
  brand,
  readOnly,
}: {
  spaceId: string
  slug: string
  sequence: SpaceDripSequence
  flow: FlowItem[]
  status: SequenceStatus
  people: { inIt: number; waiting: Record<string, number> }
  stats: Record<string, StepStat>
  /** Who a personal sequence is from, for "Plain look, from Daniel". */
  from: string
  brand: string
  readOnly: boolean
}) {
  const router = useRouter()
  const ids = useId()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const emails = flow.filter((f): f is Extract<FlowItem, { kind: 'email' }> => f.kind === 'email')
  const [picked, setPicked] = useState<string | null>(emails[0]?.stepId ?? null)
  const step = sequence.steps.find((s) => s.id === picked) ?? null
  const item = emails.find((e) => e.stepId === picked) ?? null
  const [draft, setDraft] = useState<Draft | null>(step ? { subject: step.subject, body: step.body, days: String(Math.round(step.delayHours / 24)) } : null)
  const [adding, setAdding] = useState(false)
  const disabled = readOnly || pending
  const back = `/spaces/${slug}/email/sequences`

  const run = (fn: () => Promise<ActionResult<unknown>>, done?: string, after?: (data: unknown) => void) => {
    setError(null)
    setNote(null)
    start(async () => {
      const res = await fn()
      if ('error' in res) {
        setError(res.error)
        return
      }
      if (done) setNote(done)
      after?.(res.data)
      router.refresh()
    })
  }

  const pick = (stepId: string) => {
    const s = sequence.steps.find((x) => x.id === stepId)
    setPicked(stepId)
    setDraft(s ? { subject: s.subject, body: s.body, days: String(Math.round(s.delayHours / 24)) } : null)
    setNote(null)
    setError(null)
  }

  const save = () => {
    if (!step || !draft) return
    const days = Math.max(0, Math.min(365, Number.parseInt(draft.days, 10) || 0))
    run(() => updateSequenceStep(spaceId, slug, step.id, { subject: draft.subject, body: draft.body, delayHours: days * 24, replyInThread: step.replyInThread }), 'Saved.')
  }

  const toggle = () => run(() => setSpaceSequenceEnabled(spaceId, slug, sequence.id, !sequence.enabled), sequence.enabled ? 'Paused. People keep their place.' : 'On. It starts with the next person.')

  const addEmail = () => {
    setAdding(false)
    run(
      () => addSequenceStep(spaceId, slug, sequence.id, { subject: 'A new email', body: 'Hi {{contact.first_name}},\n\n', delayHours: 48 }),
      'Email added. Write it on the right.',
      (data) => {
        const id = (data as { id?: string } | undefined)?.id
        if (id) {
          setPicked(id)
          setDraft({ subject: 'A new email', body: 'Hi {{contact.first_name}},\n\n', days: '2' })
        }
      },
    )
  }

  const addCheck = () => {
    setAdding(false)
    run(() => addSequenceCondition(spaceId, slug, sequence.id, null), 'Check added. Pick where a yes goes.')
  }

  const remove = async () => {
    if (!step) return
    const yes = await askConfirm(`Delete "${step.subject}" from this sequence? People waiting for it move to the next email.`, { yes: 'Delete email', no: 'Keep it', danger: true })
    if (yes) run(() => deleteSequenceStep(spaceId, slug, step.id), 'Deleted.', () => setPicked(null))
  }

  const setMode = (mode: 'marketing' | 'personal') => {
    if (mode === sequence.mode) return
    run(() => updateSpaceSequenceSettings(spaceId, slug, sequence.id, { mode, fromName: sequence.fromName, dailyCap: sequence.dailyCap }), 'Saved.')
  }

  const card = (key: string, icon: EmailIconName, title: string, line: string, opts: { on?: boolean; picked?: boolean; onClick?: () => void; tone?: string } = {}) => {
    const inner = (
      <>
        <span className={opts.on ? 'ic on' : opts.tone ? `ic ${opts.tone}` : 'ic'}><Icon name={icon} /></span>
        <span className="g"><span className="t1 em-blk2">{title}</span><span className="t2">{line}</span></span>
      </>
    )
    return opts.onClick ? (
      <button key={key} type="button" className={opts.picked ? 'card f em-sqcard em-sqpick' : 'card f em-sqcard'} aria-pressed={opts.picked} onClick={opts.onClick}>{inner}</button>
    ) : (
      <div key={key} className="card f em-sqcard">{inner}</div>
    )
  }

  const joint = (key: string, add = false) => (
    <div key={key} className="em-sqjoint">
      <span className="em-sqline" />
      {add && !readOnly && (
        <button className="ib em-sqadd" type="button" aria-label="Add a step here" aria-expanded={adding} onClick={() => setAdding(!adding)}><Icon name="plus" /></button>
      )}
    </div>
  )

  const parts: React.ReactNode[] = []
  flow.forEach((f, i) => {
    const last = i === flow.length - 1
    if (i > 0) parts.push(joint(`j${i}`, last))
    if (last && adding) {
      parts.push(
        <div key="addmenu" className="menu em-sqmenu" role="menu">
          <button type="button" role="menuitem" onClick={addEmail} disabled={disabled}><Icon name="mail" />An email</button>
          <button type="button" role="menuitem" onClick={addCheck} disabled={disabled}><Icon name="branch" />A check: did they RSVP to anything?</button>
        </div>,
        joint('jmenu'),
      )
    }
    if (f.kind === 'trigger') parts.push(card('t', 'calendar', f.label, f.started === 'hand' ? 'You start it, for the people you pick' : 'Starts the sequence', { on: true }))
    else if (f.kind === 'wait') parts.push(card(`w${i}`, 'clock', f.label, f.hours >= 24 ? 'Then the next morning in your time zone' : 'Counted from the email before'))
    else if (f.kind === 'email') {
      const st = stats[f.stepId]
      parts.push(card(`e${f.stepId}`, 'mail', `${f.n}. ${f.subject || 'No subject yet'}`, f.enabled ? stepLine(sequence.mode, from, st ? st.clicked : null) : 'Switched off', { picked: picked === f.stepId, onClick: () => pick(f.stepId) }))
    } else if (f.kind === 'condition') {
      parts.push(
        <div key={`c${f.stepId}`} className="card em-sqcard em-sqcond">
          <div className="f em-g20">
            <span className="ic plan"><Icon name="branch" /></span>
            <span className="g"><span className="t1 em-blk2">Did they RSVP to anything?</span><span className="t2">Checked when the email before is due</span></span>
          </div>
          <div className="em-sqyn">
            <label className="sand em-sqway">
              <span className="t1">Yes</span>
              <select className="em-sqsel" aria-label="Where a yes goes" value={f.skipTo ?? ''} disabled={disabled} onChange={(e) => run(() => setSequenceConditionSkip(spaceId, slug, f.stepId, e.target.value ? Number(e.target.value) : null), 'Saved.')}>
                <option value="">They are done</option>
                {f.later.map((l) => <option key={l.order} value={l.order}>Skip to {l.label}</option>)}
              </select>
            </label>
            <div className="sand em-sqway"><span className="t1">No</span><span className="t2 em-blk2">Keep going</span></div>
          </div>
        </div>,
      )
    } else parts.push(card('stop', 'stop', 'Stop when they reply or book', 'Applies to every step'))
  })

  const stat = item ? stats[item.stepId] : undefined
  const panel = step && draft && item ? (
    <div className="v em-sqside">
      <div className="v em-g6">
        <span className="t2">Email {item.n}</span>
        <h2 className="h2">{step.subject || 'No subject yet'}</h2>
        {people.waiting[step.id] ? <span className="t2">{people.waiting[step.id]} waiting for this one</span> : null}
      </div>
      <label className="v em-g8">
        <span className="lab">Subject</span>
        <KitInput className="in" value={draft.subject} maxLength={300} readOnly={readOnly} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
      </label>
      {sequence.mode !== 'personal' && step.designed ? (
        <div className="v em-g8">
          <span className="lab">The email</span>
          <span className="t2">Designed in the editor, in your Space&apos;s look.</span>
          <Link className="btn" href={emailStepWriteHref(slug, sequence.id, step.id)}><Icon name="pencil" />{readOnly ? 'See it in the editor' : 'Open in the editor'}</Link>
        </div>
      ) : (
        <label className="v em-g8">
          <span className="lab">The email</span>
          <KitTextarea className="in em-sqbody" rows={9} value={draft.body} readOnly={readOnly} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
        </label>
      )}
      {sequence.mode !== 'personal' && !step.designed && !readOnly && (
        <Link className="btn txt" href={emailStepWriteHref(slug, sequence.id, step.id)}><Icon name="pencil" />Open in the editor</Link>
      )}
      <label className="v em-g8">
        <span className="lab">Wait before it, in days</span>
        <KitInput className="in em-sqdays" type="number" min={0} max={365} value={draft.days} readOnly={readOnly} onChange={(e) => setDraft({ ...draft, days: e.target.value })} />
        <span className="t2">{waitLabel((Number.parseInt(draft.days, 10) || 0) * 24)}</span>
      </label>
      {!readOnly && (
        <div className="f w">
          <button className="btn ink" type="button" onClick={save} disabled={disabled}>Save</button>
          {sequence.mode === 'personal' && <button className="btn" type="button" onClick={() => run(() => sendSequenceStepTest(spaceId, step.id), 'Test sent to you. It can take a minute.')} disabled={disabled}>Send me a test</button>}
          <button className="btn txt" type="button" onClick={() => void remove()} disabled={disabled}><Icon name="trash" />Delete</button>
        </div>
      )}
      <div className="v em-g14">
        <span className="lab" id={`${ids}-as`}>Sends as</span>
        <div className="seg em-flex" role="group" aria-labelledby={`${ids}-as`}>
          <button className={sequence.mode === 'personal' ? 'on' : undefined} type="button" aria-pressed={sequence.mode === 'personal'} disabled={disabled} onClick={() => setMode('personal')}>Personal</button>
          <button className={sequence.mode === 'marketing' ? 'on' : undefined} type="button" aria-pressed={sequence.mode === 'marketing'} disabled={disabled} onClick={() => setMode('marketing')}>Newsletter</button>
        </div>
        <p className="t2">{sendsAsNote(sequence.mode, from, brand, sequence.dailyCap)}</p>
      </div>
      <div className="v em-g16 em-sqhow">
        <span className="lab">How it is doing</span>
        <dl className="em-sqdl">
          <div><dd className="num em-n30">{stat?.sent ?? 0}</dd><dt className="t2 em-mt8">Sent</dt></div>
          <div><dd className="num em-n30">{stat?.clicked ?? 0}</dd><dt className="t2 em-mt8">Clicked</dt></div>
          <div><dd className="num em-n30">{stat?.replied ?? 0}</dd><dt className="t2 em-mt8">Replied</dt></div>
        </dl>
      </div>
    </div>
  ) : (
    <div className="v em-sqside">
      <p className="t2">{emails.length ? 'Pick an email in the sequence to change it.' : 'This sequence has no emails yet. Add one with the plus under what starts it.'}</p>
      {emails.length === 0 && !readOnly && <div className="f"><button className="btn ink" type="button" onClick={addEmail} disabled={disabled}><Icon name="plus" />Write the first email</button></div>}
    </div>
  )

  const flash = (error || note) && (
    <p role={error ? 'alert' : 'status'} className={error ? 't2 em-rerr em-sqflash' : 't2 em-sqflash'}>{error ?? note}</p>
  )
  const paused = status === 'paused' && (
    <div className="note em-sqpaused"><Icon name="pause" tone="warn" /><span className="g">Paused. {people.inIt} {people.inIt === 1 ? 'person keeps their' : 'people keep their'} place, and nobody new comes in until you turn it back on.</span></div>
  )
  const toggleBtn = !readOnly && (sequence.enabled
    ? <button className="btn" type="button" onClick={toggle} disabled={disabled}><Icon name="pause" />Pause</button>
    : <button className="btn ink" type="button" onClick={toggle} disabled={disabled || emails.length === 0}>{status === 'paused' ? 'Turn back on' : 'Turn on'}</button>)
  const sub = sequenceSubline(emails.length, people.inIt, status)

  return (
    <>
      <main className="g em-ed em-donly" aria-busy={pending}>
        <header className="edh">
          <Link className="ib" href={back} aria-label="Back to sequences"><Icon name="back" /></Link>
          <div className="g"><h1 className="t1 em-sqt">{sequence.name}</h1><span className="t2">{sub}</span></div>
          <span className={PILL[status]}>{SEQUENCE_STATUS_WORD[status]}</span>
          {toggleBtn}
        </header>
        <div className="f em-edrow">
          <div className="stage em-sqstage">
            {paused}
            {flash}
            <div className="v em-sqflow">{parts}</div>
          </div>
          <aside className="side" aria-label={item ? `Email ${item.n}` : 'Sequence'}>{panel}</aside>
        </div>
      </main>
      <main className="ph em-ph em-ponly" aria-busy={pending}>
        <header className="bar">
          <Link className="ib t" href={back} aria-label="Back"><Icon name="back" /></Link>
          <div className="g"><h1 className="t1 cut em-pedt">{sequence.name}</h1><span className="t2 em-psaved">{sub}</span></div>
          {toggleBtn}
        </header>
        <div className="body em-sqpbody">
          {paused}
          {flash}
          <div className="v em-sqflow">{parts}</div>
          {panel}
        </div>
      </main>
    </>
  )
}
