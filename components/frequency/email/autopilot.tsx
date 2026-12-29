'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { isError, type ActionResult } from '@/lib/action-result'
import { addAutopilot, answerDripApproval, fixHeldDripEmail, setAutopilotMode, setAutopilotRow, skipHeldDripEmail, undoDripApproval } from '@/lib/spaces/automation-actions'
import { checkDripDraft } from '@/lib/spaces/drip-check'
import type { HeldDripEmail } from '@/lib/spaces/drip-held'
import { KitInput, KitTextarea } from './kit-field'
import { autopilotStatus, type AutopilotRow } from '@/lib/spaces/autopilot-rows'
import type { AwaitingApprovalEmail, WaitingOne } from '@/lib/spaces/drip-approval'
import type { AutopilotScreen as Screen } from '@/lib/spaces/email-autopilot'
import { announceApprovalYes, ApprovalNudge } from '@/components/spaces/automation/approval-nudge'
import { useDialogFocusTrap } from '@/components/ui/use-dialog-focus-trap'
import { Icon } from './icons'

// AUTOPILOT IN THE EMAIL APP (EMAIL-217, canvas S2 Autopilot with S2a to S2d, S4b Look before sending, S4c Approval
// expired). The emails waiting for your OK sit on top, each with Send, Skip and a look at the email; below them the
// Autopilot emails, one switch each, and how they send (Ask me first or Send on its own, chosen once through the S2b
// sheet). Every answer is the gated action the old Automation page used, with the same 10 second undo. Canvas class
// names; no hex, no em dashes, 44px targets.

const UNDO_SECONDS = 10

function waited(since: string | null): string {
  if (!since) return ''
  const hours = Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 3_600_000))
  if (!Number.isFinite(hours) || hours < 1) return 'Waiting less than an hour'
  return hours === 1 ? 'Waiting 1 hour' : `Waiting ${hours} hours`
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

export function autopilotHref(slug: string, enrollmentId?: string): string {
  return `/spaces/${slug}/email/autopilot${enrollmentId ? `/${encodeURIComponent(enrollmentId)}` : ''}`
}

/** One Send or Skip with its undo window. The list refreshes when the window closes. */
function useAnswer(spaceId: string, slug: string, enrollmentId: string, after?: () => void) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [given, setGiven] = useState<{ choice: 'send' | 'skip'; left: number } | null>(null)
  useEffect(() => {
    if (!given) return
    if (given.left <= 0) {
      if (after) after()
      else router.refresh()
      return
    }
    const t = setTimeout(() => setGiven({ ...given, left: given.left - 1 }), 1000)
    return () => clearTimeout(t)
  }, [given, router, after])
  const answer = (choice: 'send' | 'skip') => {
    setError(null)
    start(async () => {
      const res = await answerDripApproval(spaceId, slug, enrollmentId, choice)
      if (isError(res)) setError(res.error)
      else {
        setGiven({ choice, left: UNDO_SECONDS })
        // S4: the first yes offers Add to Home Screen and notifications, so the next one reaches the phone.
        if (choice === 'send') announceApprovalYes()
      }
    })
  }
  const undo = () => {
    setError(null)
    start(async () => {
      const res = await undoDripApproval(spaceId, slug, enrollmentId)
      if (isError(res)) {
        setError(res.error)
        router.refresh()
      }
      setGiven(null)
    })
  }
  return { pending, error, given, answer, undo }
}

function WaitingRow({ row, spaceId, slug, readOnly }: { row: AwaitingApprovalEmail; spaceId: string; slug: string; readOnly: boolean }) {
  const a = useAnswer(spaceId, slug, row.enrollmentId)
  const to = row.name ? `${row.name} (${row.email})` : row.email
  return (
    <li className="v em-apw">
      <Link className="em-blk2" href={autopilotHref(slug, row.enrollmentId)}>
        <span className="t1 em-blk2">{row.subject || `Email ${row.stepOrder}`}</span>
        <span className="t2 em-blk2">To {to}</span>
        <span className="t2">{row.sequenceName}, email {row.stepOrder}. {waited(row.waitingSince)}</span>
      </Link>
      {a.error && <p role="alert" className="t2 em-rerr">{a.error}</p>}
      {!readOnly && a.given && (
        <div className="f w em-apact" role="status">
          <span className="t2">{a.given.choice === 'send' ? `Sending in ${a.given.left} seconds.` : `Skipping in ${a.given.left} seconds.`}</span>
          <button className="btn" type="button" disabled={a.pending} onClick={a.undo}><Icon name="undo" />Undo</button>
        </div>
      )}
      {!readOnly && !a.given && (
        <div className="f w em-apact">
          <button className="btn ink" type="button" disabled={a.pending} onClick={() => a.answer('send')}><Icon name="send" />Send</button>
          <button className="btn" type="button" disabled={a.pending} onClick={() => a.answer('skip')}>Skip this one</button>
          <Link className="lnk em-aplook" href={autopilotHref(slug, row.enrollmentId)}>Look first</Link>
        </div>
      )}
    </li>
  )
}

function Waiting({ rows, spaceId, slug, readOnly }: { rows: AwaitingApprovalEmail[]; spaceId: string; slug: string; readOnly: boolean }) {
  if (rows.length === 0) return null
  return (
    <section className="card open v" id="waiting" aria-labelledby="em-apwait">
      <div className="v em-g4">
        <h2 className="h2" id="em-apwait">Waiting for your OK ({rows.length})</h2>
        <p className="t2">Send it, or skip it. After 48 hours with no answer, that email is let go and nobody gets it.</p>
      </div>
      <ul className="rows em-aprows">
        {rows.map((r) => <WaitingRow key={r.enrollmentId} row={r} spaceId={spaceId} slug={slug} readOnly={readOnly} />)}
      </ul>
    </section>
  )
}

/** EMAIL-228: one email the check held, as the person would read it. The check runs as you type; Save is off until
 *  it passes. A saved fix is that person's own copy of the step; the step itself is untouched. */
function HeldRow({ row, spaceId, slug, readOnly }: { row: HeldDripEmail; spaceId: string; slug: string; readOnly: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [subject, setSubject] = useState(row.draft.subject)
  const [body, setBody] = useState(row.draft.body)
  const [error, setError] = useState<string | null>(null)
  const check = checkDripDraft({ subject, body }, { to: row.email, fullName: row.fullName, orgName: row.fullName, frequencyVoice: row.frequencyVoice })
  const run = (fn: () => Promise<ActionResult<unknown>>) => {
    setError(null)
    start(async () => {
      const res = await fn()
      if (isError(res)) setError(res.error)
      else router.refresh()
    })
  }
  const sid = `em-hs-${row.enrollmentId}`
  const bid = `em-hb-${row.enrollmentId}`
  return (
    <li className="v em-g12 em-held">
      <span className="v em-g4"><span className="t1 cut">{row.email}</span><span className="t2 cut">{row.sequenceName}, email {row.stepOrder}</span></span>
      {row.reasons.length > 0 && <p className="note bad"><Icon name="alertb" /><span>Held because: {row.reasons.join(' ')}</span></p>}
      <label className="lab" htmlFor={sid}>Subject</label>
      <KitInput id={sid} className="in" type="text" value={subject} onChange={(e) => setSubject(e.target.value)} disabled={readOnly || pending} />
      <label className="lab" htmlFor={bid}>Email</label>
      <KitTextarea id={bid} className="in" rows={8} value={body} onChange={(e) => setBody(e.target.value)} disabled={readOnly || pending} />
      <ul className="v em-g4" aria-live="polite">
        {check.blocks.length === 0
          ? <li className="t2 em-ok"><Icon name="check" /> Passes the email check.</li>
          : check.blocks.map((b, i) => <li key={i} className="t2 em-rerr">Fix: {b.detail}</li>)}
      </ul>
      {error && <p role="alert" className="t2 em-rerr">{error}</p>}
      {!readOnly && (
        <div className="f w em-g12">
          <button className="btn ink" type="button" disabled={pending || check.blocks.length > 0} onClick={() => run(() => fixHeldDripEmail(spaceId, slug, row.enrollmentId, { subject, body }))}>{pending ? 'Saving' : 'Save and send on schedule'}</button>
          <button className="btn" type="button" disabled={pending} onClick={() => run(() => skipHeldDripEmail(spaceId, slug, row.enrollmentId))}>Stop emails to this person</button>
        </div>
      )}
    </li>
  )
}

function Held({ rows, spaceId, slug, readOnly }: { rows: HeldDripEmail[]; spaceId: string; slug: string; readOnly: boolean }) {
  if (rows.length === 0) return null
  return (
    <section className="card pad v em-g20" id="held" aria-labelledby="em-aphold">
      <div className="v em-g4">
        <h2 className="h2" id="em-aphold">Held by the email check ({rows.length})</h2>
        <p className="t2">These did not send because something in the words looked off for that person. Fix it and it goes on schedule.</p>
      </div>
      <ul className="rows em-aprows">
        {rows.map((r) => <HeldRow key={r.enrollmentId} row={r} spaceId={spaceId} slug={slug} readOnly={readOnly} />)}
      </ul>
    </section>
  )
}

function AutopilotItem({ row, spaceId, slug, readOnly, onPreview }: {
  row: AutopilotRow
  spaceId: string
  slug: string
  readOnly: boolean
  onPreview: () => void
}) {
  const router = useRouter()
  const [on, setOn] = useState(row.on)
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const flip = () => {
    if (readOnly || pending) return
    const next = !on
    setOn(next)
    setError(null)
    start(async () => {
      const res = await setAutopilotRow(spaceId, slug, row.sequenceIds, next)
      if (isError(res)) {
        setOn(!next)
        setError(res.error)
      } else router.refresh()
    })
  }
  return (
    <li className="f em-aprow">
      <span className="g">
        <button type="button" className="em-apopen" onClick={onPreview}>
          <span className="t1 em-blk2 em-ap16">{row.title}</span>
          <span className="t2 em-blk2">{row.when}</span>
        </button>
        {error && <span role="alert" className="t2 em-rerr em-blk2">{error}</span>}
      </span>
      <button className="ib t" type="button" aria-label={`Preview ${row.title}`} onClick={onPreview}><Icon name="eye" /></button>
      <button
        className={on ? 'sw on lk' : 'sw lk'}
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={row.title}
        disabled={readOnly || pending}
        onClick={flip}
      />
    </li>
  )
}

/** The S2c preview, and the S2b "send on their own" question, as the kit's bottom sheet. */
function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const panel = useRef<HTMLElement>(null)
  useDialogFocusTrap(true, panel)
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  return (
    <div className="em-sheet">
      <div className="scrim" onClick={onClose} />
      <section ref={panel} className="sheet" role="dialog" aria-modal="true" aria-label={label}>
        <span className="grab" />
        <header className="f sb">
          <h2 className="h2">{label}</h2>
          <button className="ib t" type="button" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </header>
        {children}
        <div className="em-gap" />
      </section>
    </div>
  )
}

/** The email as people get it: the Space's name, the words, the legal footer every send carries. */
function MailCard({ brand, subject, body }: { brand: string; subject?: string; body: string }) {
  const paras = body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
  return (
    <article className="mail">
      <div className="mb">
        <span className="h3 em-ap17">{brand}</span>
        {subject && <p className="t1 em-apsubj">{subject}</p>}
        {paras.length === 0 ? <p className="mp t2">This email has no words yet.</p> : paras.map((p, i) => (
          <p key={i} className="mp em-pre">
            {p.split(/(\{\{\s*[a-z_]+[^}]*\}\})/i).map((part, j) => {
              const tok = /^\{\{\s*([a-z_]+)/i.exec(part)
              return tok ? <span key={j} className="tok">{tok[1].replace(/_/g, ' ')}</span> : <span key={j}>{part}</span>
            })}
          </p>
        ))}
      </div>
      <div className="mfoot">You get this because you are part of {brand}.<br />[Your mailing address]<br /><span className="em-ul">Unsubscribe</span> &nbsp; <span className="em-ul">Email choices</span> &nbsp; <span className="em-ul">Privacy</span></div>
    </article>
  )
}

function ModeSeg({ own, onPick, disabled }: { own: boolean; onPick: (mode: 'ask' | 'auto') => void; disabled: boolean }) {
  return (
    <div className="seg em-apseg" role="group" aria-label="How Autopilot sends">
      <button type="button" className={own ? '' : 'on'} aria-pressed={!own} disabled={disabled} onClick={() => onPick('ask')}>Ask me first</button>
      <button type="button" className={own ? 'on' : ''} aria-pressed={own} disabled={disabled} onClick={() => onPick('auto')}>Send on its own</button>
    </div>
  )
}

export function AutopilotScreen({ spaceId, slug, brand, screen, readOnly }: { spaceId: string; slug: string; brand: string; screen: Screen; readOnly: boolean }) {
  const router = useRouter()
  const { waiting, letGo, autopilot, ownOpen, held } = screen
  const [preview, setPreview] = useState<AutopilotRow | null>(null)
  const [asking, setAsking] = useState(false)
  const [adding, setAdding] = useState(false)
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const rows = autopilot?.rows ?? []
  const own = autopilot?.sendsOnItsOwn === true
  const paused = autopilot?.pausedItself === true
  const tally = autopilot?.tally ?? { yes: 0, answered: 0 }
  const writing = adding && pending
  const thin = autopilot?.thin === true && rows.length === 0
  const status = writing ? 'Writing' : paused ? 'Paused' : rows.length > 0 ? autopilotStatus(rows) : waiting.length > 0 ? `${plural(waiting.length, 'email')} waiting` : 'Nothing waiting'
  const home = `/spaces/${slug}/email`

  const choose = (mode: 'ask' | 'auto') => {
    setError(null)
    start(async () => {
      const res = await setAutopilotMode(spaceId, slug, mode)
      if (isError(res)) setError(res.error)
      else {
        setAsking(false)
        router.refresh()
      }
    })
  }
  const pick = (mode: 'ask' | 'auto') => {
    if (readOnly || pending || (mode === 'auto') === own) return
    if (mode === 'auto') {
      if (ownOpen) setAsking(true)
    } else choose('ask')
  }
  const add = () => {
    setError(null)
    setAdding(true)
    start(async () => {
      const res = await addAutopilot(spaceId, slug)
      if (isError(res)) setError(res.error)
      else router.refresh()
      setAdding(false)
    })
  }
  const showMode = rows.length > 0 && (ownOpen || own)
  const modeLine = paused
    ? 'It went back to asking you first because several recent emails bounced. Check your list, then try again.'
    : own
      ? 'Up to 25 a day, never at night. You can undo or stop any time.'
      : 'You get a tap to approve each one. It waits 48 hours, then lets go.'

  const content = (
    <>
      {letGo > 0 && (
        <p className="note wait" role="status">
          <Icon name="clock" />
          <span>{letGo === 1 ? '1 email was' : `${letGo} emails were`} let go this week because no one answered within 48 hours. Nothing was sent.</span>
        </p>
      )}
      {paused && (
        <p className="note bad" role="status">
          <Icon name="alertb" />
          <span><b>Autopilot paused itself.</b> Several recent emails bounced. Nobody else gets one until you look.</span>
        </p>
      )}
      <Waiting rows={waiting} spaceId={spaceId} slug={slug} readOnly={readOnly} />
      <Held rows={held} spaceId={spaceId} slug={slug} readOnly={readOnly} />
      {!readOnly && <ApprovalNudge />}
      {autopilot && rows.length > 0 && (
        <>
          <p className="em-apintro">Written from your Space page, in your words and colors. Turn off any you do not want.</p>
          <section className="card" aria-label="Autopilot emails">
            <ul className="rows">
              {rows.map((r) => (
                <AutopilotItem key={r.key} row={r} spaceId={spaceId} slug={slug} readOnly={readOnly} onPreview={() => setPreview(r)} />
              ))}
            </ul>
          </section>
          <section className="card">
            <div className="row em-aprec">
              <span className="g"><span className="t1 em-blk2 em-ap16">Booking and ticket receipts</span><span className="t2">3 emails that always send right away</span></span>
              <Icon name="check" />
            </div>
          </section>
        </>
      )}
      {writing && autopilot && (
        <>
          {/* S2e: Vera is writing them. */}
          <div className="card f em-apwrite" role="status">
            <span className="orb think" />
            <span className="g">
              <span className="t1 em-blk2">Reading your Space page</span>
              <span className="t2">{autopilot.missing > 0 ? plural(autopilot.missing, 'email') : 'A few emails'}, about a minute. You can leave and come back.</span>
            </span>
          </div>
          <section className="card" aria-busy="true" aria-label="Writing your Autopilot emails">
            <div className="rows">
              {[56, 66, 48, 60, 44, 62].slice(0, Math.max(1, Math.min(6, autopilot.missing || 6))).map((w, i) => (
                <div className="row" key={i}>
                  <span className="g v em-apsk">
                    <span className="sk em-apsk1" style={{ width: `${w}%` }} />
                    <span className="sk em-apsk2" />
                  </span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
      {thin && !writing && !readOnly && (
        <section className="card em-apthin">
          {/* S2f: not enough to go on yet. */}
          <div className="v em-err">
            <span className="ic"><Icon name="doc" /></span>
            <h2 className="h2">Vera needs a little more</h2>
            <p>Add your services or one event to your Space page, and she can write these in your words.</p>
            <div className="f w">
              <Link className="btn ink" href={`/spaces/${slug}/settings/services`}>Add services</Link>
              <Link className="btn" href={`/events/new?space=${encodeURIComponent(spaceId)}`}>Add an event</Link>
            </div>
          </div>
        </section>
      )}
      {autopilot && !thin && !writing && (rows.length === 0 || autopilot.missing > 0) && !readOnly && (
        <section className="card">
          <div className="v em-err">
            <span className="ic"><Icon name="sparkle" /></span>
            <h2 className="h2">{rows.length === 0 ? 'Turn on Autopilot' : `${plural(autopilot.missing, 'more email')} fit your Space`}</h2>
            <p>Autopilot sends a short email at the moments that matter: a welcome when someone follows you, a note before and after your events, and a check-in after a booking. Each one waits for your OK. People who unsubscribed, bounced or marked you as spam are always left out.</p>
            <div className="f w"><button className="btn ink" type="button" disabled={pending} onClick={add}>{pending ? 'Writing them' : rows.length === 0 ? 'Turn on Autopilot' : `Add ${autopilot.missing} more`}</button></div>
          </div>
        </section>
      )}
      {!autopilot && waiting.length === 0 && held.length === 0 && (
        <section className="card em-empty">
          <div className="v em-err">
            <span className="ic"><Icon name="check" /></span>
            <h2 className="h2">Nothing is waiting for you</h2>
            <p>When a sequence that asks first has an email ready, it waits here for your OK.</p>
            <div className="f w"><Link className="btn" href={`/spaces/${slug}/email/sequences`}>See sequences</Link></div>
          </div>
        </section>
      )}
      {error && !asking && <p role="alert" className="t2 em-rerr">{error}</p>}
    </>
  )

  const mode = showMode && (
    <div className="v em-apmode">
      <ModeSeg own={own} onPick={pick} disabled={readOnly || pending} />
      <p className="t2 em-apc">{modeLine}</p>
    </div>
  )

  return (
    <>
      <main className="main em-donly">
        <header className="head">
          <div className="v em-g12">
            <h1 className="h1">Autopilot</h1>
            <p role="status">{status}</p>
          </div>
          <Link className="btn" href={`/spaces/${slug}/email/sequences`}>Sequences</Link>
        </header>
        <div className="v em-apdesk">
          {content}
          {mode && <section className="card open">{mode}</section>}
        </div>
      </main>
      <main className="ph em-ph gr em-ponly">
        <header className="bar">
          <Link className="ib t" href={home} aria-label="Back"><Icon name="back" /></Link>
          <div className="g"><h1 className="t1 cut em-pedt">Autopilot</h1><span className="t2 cut em-blk2" role="status">{status}</span></div>
        </header>
        <div className="body em-apbody">{content}</div>
        {mode && <div className="bot em-apbot">{mode}</div>}
      </main>
      {preview && (
        <Sheet label={preview.title} onClose={() => setPreview(null)}>
          <div className="v em-apsheet">
            <p className="t2">{preview.when}</p>
            {preview.emails.map((e, i) => <MailCard key={i} brand={brand} subject={e.subject} body={e.body} />)}
            <div className="f em-apbtns">
              {preview.sequenceIds[0] && <Link className="btn" href={`/spaces/${slug}/email/sequences/${encodeURIComponent(preview.sequenceIds[0])}`}><Icon name="pencil" />Change the words</Link>}
              <button className="btn ink" type="button" onClick={() => setPreview(null)}>Looks good</button>
            </div>
          </div>
        </Sheet>
      )}
      {asking && (
        <Sheet label="Let these send on their own?" onClose={() => { setAsking(false); setError(null) }}>
          <div className="v em-apsheet">
            <p>
              {tally.answered > 0 ? `You have said yes to ${tally.yes} of the last ${tally.answered}. ` : ''}
              From now on, the {plural(rows.length, 'email')} go out when their moment comes.
            </p>
            <ul className="sand rows">
              <li className="chk"><Icon name="check" />People who opted out never get one</li>
              <li className="chk"><Icon name="check" />Up to 25 a day, never 8 PM to 7 AM</li>
              <li className="chk"><Icon name="check" />It stops itself if something looks off</li>
            </ul>
            {error && <p role="alert" className="t2 em-rerr">{error}</p>}
            <button className="btn ink lg full" type="button" disabled={pending} onClick={() => choose('auto')}>{pending ? 'Saving' : 'Send on their own'}</button>
            <button className="btn lg full" type="button" disabled={pending} onClick={() => { setAsking(false); setError(null) }}>Keep asking me</button>
          </div>
        </Sheet>
      )}
    </>
  )
}

/** S4b LOOK BEFORE SENDING, and S4c when it already let go. */
export function LookBeforeSending({ spaceId, slug, brand, one, readOnly }: { spaceId: string; slug: string; brand: string; one: WaitingOne; readOnly: boolean }) {
  const router = useRouter()
  const back = autopilotHref(slug)
  const a = useAnswer(spaceId, slug, one.enrollmentId, () => router.replace(back))
  const gone = one.state === 'gone'
  const change = `/spaces/${slug}/email/sequences/${encodeURIComponent(one.sequenceId)}`
  const sub = gone ? 'Not sent' : `To ${one.to}`
  const note = gone && (
    <p className="note wait" role="status">
      <Icon name="clock" />
      <span><b>This one let go.</b> Nobody answered within 48 hours, so nobody got it.</span>
    </p>
  )
  const actions = gone ? (
    <Link className="btn ink lg full" href={back}>OK</Link>
  ) : readOnly ? null : a.given ? (
    <div className="f w em-apact" role="status">
      <span className="t2">{a.given.choice === 'send' ? `Sending in ${a.given.left} seconds.` : `Skipping in ${a.given.left} seconds.`}</span>
      <button className="btn" type="button" disabled={a.pending} onClick={a.undo}><Icon name="undo" />Undo</button>
    </div>
  ) : (
    <>
      <button className="btn ink lg full" type="button" disabled={a.pending} onClick={() => a.answer('send')}><Icon name="send" />Send to {one.to}</button>
      <div className="f em-apbtns">
        <Link className="btn" href={change}>Change the words</Link>
        <button className="btn" type="button" disabled={a.pending} onClick={() => a.answer('skip')}>Skip this one</button>
      </div>
    </>
  )
  const mail = <MailCard brand={brand} subject={one.subject} body={one.body} />
  return (
    <>
      <main className="g em-ed em-donly">
        <header className="edh">
          <Link className="ib" href={back} aria-label="Back to Autopilot"><Icon name="back" /></Link>
          <div className="g"><h1 className="t1 em-sqt">{one.sequenceName}, email {one.stepOrder}</h1><span className="t2">{sub}{one.waitingSince ? `. ${waited(one.waitingSince)}` : ''}</span></div>
          <span className={gone ? 'st' : 'st wait'}>{gone ? 'Let go' : 'Waiting for your OK'}</span>
        </header>
        <div className="stage em-sqstage">
          <div className="v em-aplook1">
            {note}
            {mail}
            {a.error && <p role="alert" className="t2 em-rerr">{a.error}</p>}
            <div className="v em-apfoot">{actions}</div>
          </div>
        </div>
      </main>
      <main className="ph em-ph em-ponly">
        <header className="bar">
          <Link className="ib t" href={back} aria-label="Back"><Icon name="back" /></Link>
          <div className="g"><h1 className="t1 cut em-pedt">{one.sequenceName}</h1><span className="t2 cut em-blk2" role="status">{sub}</span></div>
        </header>
        <div className="body em-apmail">{note}{mail}{a.error && <p role="alert" className="t2 em-rerr">{a.error}</p>}</div>
        {actions && <div className="bot em-apbot">{actions}</div>}
      </main>
    </>
  )
}
