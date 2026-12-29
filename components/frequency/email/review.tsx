'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { loadSpaceEmailReview, pickSpaceEmailAudience, requestSpaceEmailApproval, scheduleSpaceEmail, type EmailReview } from '@/lib/spaces/email-editor-actions'
import { emailTabHref } from '@/lib/spaces/email-app-core'
import { leftOutLine } from '@/lib/spaces/email-writer-core'
import { audiencePreviewReady } from '@/lib/spaces/audience-eligibility'
import {
  dayWords,
  getsItWords,
  leftOutTotal,
  phoneGoesToWords,
  pickedInstant,
  reviewFootnote,
  sendButtonWords,
  tomorrowDay,
  usualTime,
  whenWords,
  askApprovalWords,
  zoneWord,
  type WhenChoice,
} from '@/lib/spaces/email-review-core'
import type { EditorCheck } from '@/lib/spaces/email-editor-core'
import type { EmailEditor } from './use-email-editor'
import type { EditorBrand } from './editor'
import { useDialogFocusTrap } from '@/components/ui/use-dialog-focus-trap'
import { useIsPhone } from './use-phone'
import { useSendQueue } from './send-queue'
import { useWriterHost } from './writer-host'
import { Icon } from './icons'
import { KitInput } from './kit-field'

// REVIEW AND SEND (EMAIL-193, canvas D5 / P6 and their states). Desktop: a drawer over the editor. Phone: its own
// screen. Who it goes to (counted the way the send counts, with who is left out and why, and Change), when (now, the
// usual 8 AM in the Space's zone, or a picked day and time), how it looks, what the checks found, and one button that
// says what will happen and to how many. Send now hands off to the 10 second undo in the frame (send-queue.tsx) and
// goes back to Emails; nothing leaves before the count ends. Every server gate is unchanged.

type Phase = 'loading' | 'ready' | 'failed' | 'gone'

function reviewNote(checks: readonly EditorCheck[]): { state: 'pass' | 'look' | 'fix'; lead: string; rest: string; fix: EditorCheck | null } {
  const fix = checks.filter((c) => c.state === 'fix')
  const look = checks.filter((c) => c.state === 'look')
  if (fix.length) return { state: 'fix', lead: fix.length === 1 ? 'One thing to fix first.' : `${fix.length} things to fix first.`, rest: fix[0].label, fix: fix[0] }
  if (look.length) return { state: 'look', lead: `${checks.length - look.length} of ${checks.length} checks passed.`, rest: look[0].label, fix: look[0] }
  return { state: 'pass', lead: `All ${checks.length} checks passed.`, rest: '', fix: null }
}

export function EmailReviewPanel({
  ed,
  spaceId,
  slug,
  id,
  brand,
  onClose,
  onFix,
  onPreview,
}: {
  ed: EmailEditor
  spaceId: string
  slug: string
  id: string
  brand: EditorBrand
  onClose: () => void
  onFix: (c: EditorCheck) => void
  onPreview: () => void
}) {
  const router = useRouter()
  const queue = useSendQueue()
  // EMAIL-244: in the contact panel's popup a held send closes the popup (the countdown keeps going on the page).
  const host = useWriterHost()
  const leave = () => (host ? host.close() : router.push(emailTabHref(slug, 'emails')))
  const uid = useId()
  // Review is drawn twice (drawer and phone screen); focus is held in the one on screen.
  const phoneNow = useIsPhone()
  const deskPanel = useRef<HTMLElement>(null)
  const phonePanel = useRef<HTMLDivElement>(null)
  useDialogFocusTrap(!phoneNow, deskPanel)
  useDialogFocusTrap(phoneNow, phonePanel)
  const [nowMs] = useState(() => Date.now())
  const [phase, setPhase] = useState<Phase>('loading')
  const [data, setData] = useState<EmailReview | null>(null)
  const [when, setWhen] = useState<WhenChoice>('usual')
  const [day, setDay] = useState('')
  const [time, setTime] = useState('09:30')
  const [lists, setLists] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sendFailed, setSendFailed] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Save what is on screen first, so Review reads the email as it stands, then count who gets it.
  useEffect(() => {
    let live = true
    void (async () => {
      await ed.flush()
      const r = await loadSpaceEmailReview(spaceId, id).catch(() => null)
      if (!live) return
      if (!r) {
        setPhase('gone')
        return
      }
      setData(r)
      setDay(tomorrowDay(Date.now(), r.timeZone))
      setPhase(audiencePreviewReady(r.summary) || r.summary.state === 'unavailable' ? 'ready' : 'failed')
    })()
    return () => {
      live = false
    }
    // Once per opening: the email is saved and counted when Review opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spaceId, id])

  const tz = data?.timeZone ?? null
  const counted = data && audiencePreviewReady(data.summary) ? data.summary.eligible : null
  const counting = phase === 'loading' || (busy && counted === null)
  const leftOut = data && audiencePreviewReady(data.summary) ? leftOutTotal(data.summary.excluded) : 0
  const at: Date | null = when === 'now' ? null : when === 'usual' ? usualTime(nowMs, tz) : pickedInstant(day, time, tz)
  const pickMissing = when === 'pick' && (!at || at.getTime() <= nowMs)
  const note = reviewNote(ed.checks)
  const blocked = note.state === 'fix'
  const nobody = counted === 0
  const approval = data?.approval ?? null
  const disabled = ed.readOnly || busy || counting || blocked || nobody || pickMissing || counted === null || Boolean(approval?.asked)

  const changeList = async (key: string) => {
    setLists(false)
    if (!data || key === data.key) return
    setBusy(true)
    setError(null)
    const res = await pickSpaceEmailAudience(spaceId, id, key)
    setBusy(false)
    if ('error' in res) {
      setError(res.error)
      return
    }
    setData({ ...data, key, label: data.lists.find((l) => l.key === key)?.label ?? data.label, summary: res.data.summary })
  }

  const go = async () => {
    if (disabled || counted === null) return
    setError(null)
    setSendFailed(false)
    setBusy(true)
    const saved = await ed.flush()
    if (!saved) {
      setBusy(false)
      setSendFailed(true)
      return
    }
    // EMAIL-218 (D5d / P6d): a writer who cannot approve asks instead. Nothing sends until an approver sends it.
    if (approval) {
      const res = await requestSpaceEmailApproval(spaceId, slug, id, at ? whenWords(at, nowMs, tz) : null)
      setBusy(false)
      if ('error' in res) {
        setSendFailed(true)
        setError(res.error)
        return
      }
      if (data) setData({ ...data, approval: { ...approval, asked: true } })
      return
    }
    if (!at) {
      if (!queue) {
        setBusy(false)
        setError('Open this email from Email to send it.')
        return
      }
      const words = `Sending to ${counted.toLocaleString('en-US')} ${counted === 1 ? 'person' : 'people'}`
      queue.holdSend({ spaceId, slug, id, words })
      leave()
      return
    }
    const res = await scheduleSpaceEmail(spaceId, slug, id, at.toISOString())
    setBusy(false)
    if ('error' in res) {
      setSendFailed(true)
      setError(res.error)
      return
    }
    queue?.noteScheduled({ spaceId, slug, id, words: `Scheduled for ${whenWords(at, nowMs, tz)}` })
    leave()
  }

  const sendFoot = reviewFootnote({ counting, blocked, pickMissing, failed: sendFailed, nobody })
  const footnote = approval && !blocked && !counting && !sendFailed
    ? approval.asked ? 'Asked. Nothing sends until it is approved' : `${approval.approvers} gets a note. Nothing sends until it is approved`
    : sendFoot
  const sendLabel = (phone: boolean) => (blocked ? sendButtonWords({ when: at, count: null, nowMs, tz, phone }) : counting ? 'Counting people' : sendButtonWords({ when: at, count: counted, nowMs, tz, phone }))
  const label = (phone: boolean) => !approval || counting || blocked
    ? sendLabel(phone)
    : approval.asked ? `Waiting for ${approval.approvers}` : askApprovalWords(approval.approvers, at ? whenWords(at, nowMs, tz) : null, phone)

  const goesTo = (phone: boolean) => (
    <div>
      <span className="lab em-rlab">Goes to</span>
      {counting && !data ? (
        <div className="sand em-rsand em-rskel" aria-busy="true"><span className="sk" /><span className="sk em-sk2" /></div>
      ) : phone ? (
        <button type="button" className="sand row em-rprow" onClick={() => setLists(true)} disabled={ed.readOnly}>
          <span className="g">
            <span className="t1 em-blk2">{data?.label}</span>
            <span className="t2">{counted === null ? 'Could not count yet' : phoneGoesToWords(counted, leftOut)}</span>
          </span>
          <Icon name="chevright" />
        </button>
      ) : (
        <div className="sand em-rsand">
          <div className="f">
            <span className="g">
              <span className="t1 em-blk2">{data?.label}</span>
              <span className="t2">{counted === null ? 'Could not count yet' : getsItWords(counted)}</span>
            </span>
            <button className="lnk em-r155" type="button" onClick={() => setLists(!lists)} aria-expanded={lists} disabled={ed.readOnly}>Change</button>
          </div>
          {data && audiencePreviewReady(data.summary) && <p className="t2 em-rleft">{leftOutLine(data.summary.excluded)}</p>}
        </div>
      )}
      {lists && data && (
        <ul className="rows em-rlists" role="listbox" aria-label="Pick who gets it">
          {data.lists.map((l) => (
            <li key={l.key}>
              <button type="button" role="option" aria-selected={l.key === data.key} className={l.key === data.key ? 'radio on em-rlist' : 'radio em-rlist'} onClick={() => void changeList(l.key)}>
                <span className="t1 nb">{l.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )

  const whenPick = (phone: boolean) => (
    <fieldset className="v em-rwhen">
      <legend className="lab em-rleg">When</legend>
      {(['now', 'usual', 'pick'] as const).map((w) => (
        <label key={w} className={when === w ? 'radio on em-rradio' : 'radio em-rradio'}>
          <KitInput type="radio" name={`${uid}-when`} checked={when === w} onChange={() => setWhen(w)} disabled={ed.readOnly} />
          <span className="t1 nb">{w === 'now' ? 'Now' : w === 'usual' ? 'Tomorrow, 8:00 AM' : 'Pick a time'}</span>
          <span className="t2 g em-rr">
            {w === 'now' ? 'Starts right away' : w === 'usual' ? 'Your usual time' : when === 'pick' && at ? dayWords(at, tz) : phone ? 'Any day' : 'Any day, in your time zone'}
          </span>
        </label>
      ))}
      {when === 'pick' && (
        <div className="em-rpick">
          <label className="v em-rpf">
            <span className="lab">Day</span>
            <KitInput className="in" type="date" value={day} min={tomorrowDay(nowMs - 24 * 3600_000, tz)} onChange={(e) => setDay(e.target.value)} />
          </label>
          <label className="v em-rpf">
            <span className="lab">Time ({zoneWord(tz, nowMs)})</span>
            <KitInput className="in" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        </div>
      )}
    </fieldset>
  )

  const looks = (phone: boolean) => (
    <div>
      <span className="lab em-rlab">How it looks</span>
      <div className="em-rlooks">
        {(['light', 'dark'] as const).map((k) => (
          <button key={k} type="button" className="v em-rlook" onClick={onPreview}>
            <div className={k === 'dark' ? 'th em-rth em-rthd' : 'th em-rth'}>
              <div className="f em-rth1">
                <span className="av em-rav">{brand.name.slice(0, 1).toUpperCase()}</span>
                <span className="cut em-rthn">{brand.name}</span>
              </div>
              <span className="cut em-rths">{ed.subject || 'No subject yet'}</span>
              <span className="cut em-rthp">{ed.preheader || 'No preview line yet'}</span>
              <span className="em-rthl" />
              <span className="em-rthb em-w60" />
              <span className="em-rthb em-w85" />
            </div>
            <span className="t2 em-rcap">{k === 'dark' ? (phone ? 'Dark' : 'Phone, dark') : phone ? 'Inbox' : 'Phone'}</span>
          </button>
        ))}
        <button type="button" className="v em-rlook" onClick={onPreview}>
          <div className="em-rdesk">
            <div className="em-rpeek">
              <span className="em-rpk1">{brand.name}</span>
              <span className="em-rpk2" />
              <span className="em-rpk3" />
              <span className="em-rpk4" />
            </div>
          </div>
          <span className="t2 em-rcap">{phone ? 'Opened' : 'Desktop'}</span>
        </button>
      </div>
    </div>
  )

  const noteBox = sendFailed ? (
    <div className="note bad">
      <Icon name="alert" tone="dng" />
      <span className="g"><b>That did not go through.</b> {error ?? 'Your email is safe and nobody has had it. Try again in a minute.'}</span>
      <button className="lnk nb" type="button" onClick={() => void go()}>Try again</button>
    </div>
  ) : (
    <div className={note.state === 'pass' ? 'note on' : note.state === 'fix' ? 'note bad' : 'note'}>
      <Icon name={note.state === 'pass' ? 'check' : 'alert'} tone={note.state === 'pass' ? 'ok' : note.state === 'fix' ? 'dng' : 'warn'} />
      <span className="g"><b>{note.lead}</b>{note.rest ? ` ${note.rest.replace(/\.+$/, '')}.` : ''}</span>
      {note.fix?.fix && (
        <button className="lnk nb em-rfix" type="button" onClick={() => { onClose(); onFix(note.fix as EditorCheck) }}>Fix it</button>
      )}
    </div>
  )

  const buttons = (phone: boolean) => (
    <>
      <button className="btn ink lg full" type="button" disabled={disabled} onClick={() => void go()}>{label(phone)}</button>
      <div className="f sb">
        <button className="btn txt sm em-rtest" type="button" disabled={ed.readOnly || ed.testing} onClick={() => void ed.sendTest()}>{ed.testing ? 'Sending' : 'Send me a test'}</button>
        <span className="t2 em-rr">{footnote}</span>
      </div>
      {error && !sendFailed && <p role="alert" className="t2 em-rerr">{error}</p>}
    </>
  )

  if (phase === 'gone') {
    return (
      <>
        <div className="scrim em-rscrim em-donly" onClick={onClose} />
        <section ref={deskPanel} className="drawer em-rdrawer em-donly" role="dialog" aria-modal="true" aria-labelledby={`${uid}-gone`}>
          <header className="f sb em-rhead"><h2 className="h2" id={`${uid}-gone`}>This email cannot be sent from here</h2><button className="ib" type="button" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
          <div className="v g em-rbody"><p className="t2">It may have gone out already or been scheduled. Emails lists where every email is.</p></div>
        </section>
        <div className="ph em-ph em-ponly em-rphone">
          <header className="bar"><button className="ib t" type="button" aria-label="Back" onClick={onClose}><Icon name="back" /></button><div className="g"><h2 className="t1 cut em-rpt">Review and send</h2></div></header>
          <div className="body"><p className="t2">This email cannot be sent from here. It may have gone out already or been scheduled.</p></div>
        </div>
      </>
    )
  }

  return (
    <>
      <div className="scrim em-rscrim em-donly" onClick={onClose} />
      <section ref={deskPanel} className="drawer em-rdrawer em-donly" role="dialog" aria-modal="true" aria-labelledby={`${uid}-rv`}>
        <header className="f sb em-rhead">
          <h2 className="h2" id={`${uid}-rv`}>Review and send</h2>
          <button className="ib" type="button" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="v g em-rbody">
          {goesTo(false)}
          {whenPick(false)}
          {looks(false)}
          {noteBox}
        </div>
        <footer className="v em-rfoot">{buttons(false)}</footer>
      </section>

      <div ref={phonePanel} className="ph em-ph em-ponly em-rphone" role="dialog" aria-modal="true" aria-labelledby={`${uid}-prv`}>
        <header className="bar">
          <button className="ib t" type="button" aria-label="Back" onClick={onClose}><Icon name="back" /></button>
          <div className="g"><h2 className="t1 cut em-rpt" id={`${uid}-prv`}>Review and send</h2></div>
        </header>
        <div className="body em-rpbody">
          {goesTo(true)}
          {whenPick(true)}
          {looks(true)}
          {noteBox}
        </div>
        <div className="bot em-rpbot">{buttons(true)}</div>
      </div>
    </>
  )
}
