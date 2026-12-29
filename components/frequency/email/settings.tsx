'use client'

import Link from 'next/link'
import { useId, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { isError } from '@/lib/action-result'
import { askConfirm } from '@/lib/ui/ask'
import { setSpaceEmailEnabled } from '@/lib/spaces/campaigns-actions'
import { setSpaceEmailStyle, setSpaceEmailVoice } from '@/lib/spaces/email-style-actions'
import { resumeOutreachInbox } from '@/lib/spaces/automation-actions'
import { EMAIL_BUTTON_SWATCHES, EMAIL_SAFETY_RULES, emailOffLine, inboxLine, styleWithButtonColor, turnOffQuestion } from '@/lib/spaces/email-settings-core'
import type { OutreachInboxView } from '@/lib/comms/outreach-gmail-core'
import { EmailSender, type SenderProps } from './settings-sender'
import { Icon } from './icons'
import { KitInput } from './kit-field'
import { HOME_TZ } from '@/lib/time/home-zone'
import { LEFT_KIND_WORD, LEFT_LIST_WORD, leftKind, leftLine, leftList, leftSummary, leftTrendLine, type LeftKind, type LeftRow } from '@/lib/spaces/email-left-core'

// EMAIL SETTINGS (EMAIL-198, canvas D9 / P11). How this Space's email looks, the sending inboxes (staff, root Space),
// who it comes from, and the safety rules. The rules are facts that always hold, so they read "Always on" and have no
// switch; the one switch is email for the whole Space. Turning it off asks first; turning it back on keeps the
// owner's anti-spam promise (setSpaceEmailEnabled refuses without it).

const SPACE_EMAIL_POLICY_HREF = '/space-email-policy'

export interface EmailSettingsProps {
  spaceId: string
  slug: string
  readOnly: boolean
  emailOn: boolean
  scheduled: number
  sequences: number
  look: {
    /** The Space brand's own button color (data, from the Space). */
    brand: string
    /** The button color in use now. */
    current: string
    /** The saved style override, kept whole when only the button color changes. */
    style: Record<string, string>
    /** Each swatch's four button slots, made on the server from its accent. */
    accents: Record<string, Record<string, string>>
    canvas: string
    surface: string
    text: string
    border: string
  }
  inboxes: { list: OutreachInboxView[]; canResume: boolean } | null
  sender: SenderProps | null
  leftOut: LeftRow[]
  /** EMAIL-218 (D9 Safety): who approves a Frequency email before it goes out (the root Space only). */
  approvers?: string | null
  /** EMAIL-225 (D9): the heading face and the sign-off, with the two faces' names. */
  voice?: { headingFont: 'display' | 'sans'; signOff: string; faces: { display: string; sans: string } }
}

function Saved({ state }: { state: 'idle' | 'saving' | 'saved' | 'failed' }) {
  if (state === 'idle') return null
  return (
    <span className="t2 f em-g8" role="status">
      {state === 'saved' ? <Icon name="check" /> : null}
      {state === 'saving' ? 'Saving' : state === 'saved' ? 'Saved' : 'We could not save that. Try again.'}
    </span>
  )
}

/** Turning email on: the owner reads the policy and promises once (EmailEnableCard's rule, in the kit). */
function TurnOn({ spaceId, slug, onDone }: { spaceId: string; slug: string; onDone: () => void }) {
  const router = useRouter()
  const [yes, setYes] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  return (
    <div className="v em-g16 em-ston">
      <p>Read the <Link className="lnk" href={SPACE_EMAIL_POLICY_HREF} target="_blank" rel="noopener noreferrer">Space email policy</Link> before you turn it on. It covers who you can email, what you can send, and the daily limit.</p>
      <label className={yes ? 'radio on' : 'radio'}>
        <KitInput type="checkbox" checked={yes} onChange={(e) => setYes(e.target.checked)} />
        <span className="g">I have permission to email these people and will follow anti-spam rules.</span>
      </label>
      {error && <p role="alert" className="t2 em-rerr">{error}</p>}
      <div className="f em-g8">
        <button className="btn ink" type="button" disabled={!yes || pending} onClick={() => start(async () => {
          const res = await setSpaceEmailEnabled(spaceId, slug, true, yes)
          if (isError(res)) return setError(res.error)
          onDone()
          router.refresh()
        })}>{pending ? 'Turning on' : 'Turn email on'}</button>
        <button className="btn" type="button" onClick={onDone}>Not now</button>
      </div>
    </div>
  )
}

function Look({ slug, look, voice, readOnly, onSave }: { slug: string; look: EmailSettingsProps['look']; voice: EmailSettingsProps['voice']; readOnly: boolean; onSave: (s: 'saving' | 'saved' | 'failed') => void }) {
  const router = useRouter()
  const labId = useId()
  const fontId = useId()
  const [heading, setHeading] = useState<'display' | 'sans'>(voice?.headingFont ?? 'display')
  const pickFont = async (f: 'display' | 'sans') => {
    if (readOnly || !voice || f === heading) return
    setHeading(f)
    onSave('saving')
    const res = await setSpaceEmailVoice(slug, { headingFont: f, signOff: voice.signOff })
    onSave(isError(res) ? 'failed' : 'saved')
  }
  const [current, setCurrent] = useState(look.current.toLowerCase())
  const choices = [{ label: 'Your brand', hex: look.brand, accent: null as Record<string, string> | null }, ...EMAIL_BUTTON_SWATCHES.map((s) => ({ ...s, accent: look.accents[s.label] ?? null }))]
  const pick = async (hex: string, accent: Record<string, string> | null) => {
    if (readOnly) return
    setCurrent(hex.toLowerCase())
    onSave('saving')
    const res = await setSpaceEmailStyle(slug, styleWithButtonColor(look.style, accent))
    onSave(isError(res) ? 'failed' : 'saved')
    if (!isError(res)) router.refresh()
  }
  return (
    <section className="card open">
      <div className="f sb em-sch"><h2 className="h2">Look</h2></div>
      <div className="f em-slook">
        <div className="v g em-g20">
          <p>Starts from your Space brand. Plain emails skip the frame.</p>
          <div className="v em-g12">
            <span className="lab" id={labId}>Button and links</span>
            <div className="f em-g14" role="group" aria-labelledby={labId}>
              {choices.map((c) => {
                const on = current === c.hex.toLowerCase()
                return (
                  <button key={c.label} type="button" className={on ? 'em-swatch on' : 'em-swatch'} aria-label={c.label} aria-pressed={on} disabled={readOnly} onClick={() => void pick(c.hex, c.accent)} style={{ background: c.hex }} />
                )
              })}
            </div>
          </div>
          {voice && (
            <div className="v em-g12">
              <span className="lab" id={fontId}>Heading font</span>
              <div className="f w em-g12" role="group" aria-labelledby={fontId}>
                {(['display', 'sans'] as const).map((f) => (
                  <button key={f} type="button" className={heading === f ? 'pill on' : 'pill'} aria-pressed={heading === f} disabled={readOnly} onClick={() => void pickFont(f)}>{voice.faces[f]}</button>
                ))}
              </div>
            </div>
          )}
        </div>
        {/* A small mail in the Space's own email colors (stored values, not literals in code). */}
        <div aria-hidden="true" className="em-smail" style={{ background: look.canvas }}>
          <div className="v em-g12 em-smailin" style={{ background: look.surface }}>
            <span className="em-smh" style={{ background: look.text }} />
            <span className="em-sml" style={{ background: look.border }} />
            <span className="em-sml em-w80" style={{ background: look.border }} />
            <span className="em-smb" style={{ background: current }} />
          </div>
        </div>
      </div>
    </section>
  )
}

/** EMAIL-223 (D9 "See the 6 addresses"): the addresses that bounced on a paused inbox, to clean the list. */
function Bounced({ list }: { list: string[] }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <>
      <button className="lnk em-sres" type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{open ? 'Hide the addresses' : `See the ${list.length} ${list.length === 1 ? 'address' : 'addresses'}`}</button>
      {open && <ul id={id} className="em-sbounced">{list.map((e) => <li key={e} className="t2 cut">{e}</li>)}</ul>}
    </>
  )
}

/** EMAIL-225 (D9 Sender "Sign-off"): a line or two under every email, saved when you leave the field. */
function SignOff({ slug, voice, readOnly, onSave }: { slug: string; voice: NonNullable<EmailSettingsProps['voice']>; readOnly: boolean; onSave: (s: 'saving' | 'saved' | 'failed') => void }) {
  const id = useId()
  const [value, setValue] = useState(voice.signOff)
  const [last, setLast] = useState(voice.signOff)
  const save = async () => {
    if (readOnly || value.trim() === last.trim()) return
    onSave('saving')
    const res = await setSpaceEmailVoice(slug, { headingFont: voice.headingFont, signOff: value })
    if (isError(res)) return onSave('failed')
    setLast(value)
    onSave('saved')
  }
  return (
    <div className="v em-g8">
      <label className="lab" htmlFor={id}>Sign-off</label>
      <KitInput id={id} className="in" type="text" value={value} maxLength={200} placeholder="See you there" readOnly={readOnly} onChange={(e) => setValue(e.target.value)} onBlur={() => void save()} />
      <span className="t2">Goes under the words of every email from this Space, before the footer.</span>
    </div>
  )
}

function Inboxes({ slug, list, canResume }: { slug: string; list: OutreachInboxView[]; canResume: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  return (
    <section className="card open">
      <div className="f sb em-sch"><h2 className="h2">Sending inboxes</h2><span className="t2">Staff only</span></div>
      {list.length === 0 ? <p className="t2 em-spad">No outreach inboxes yet.</p> : (
        <ul className="rows em-srows">
          {list.map((i) => {
            const on = i.state === 'active'
            return (
              <li key={i.id} className="f em-sinbox">
                <span className={on ? 'ic on' : 'ic bad'}><Icon name={on ? 'mail' : 'pause'} /></span>
                <span className="g v em-g8">
                  <span className="t1">{i.address}</span>
                  {on && i.capToday > 0 && <span className="meter" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.round((i.sentToday / i.capToday) * 100))}%` }} /></span>}
                  <span className="t2">{inboxLine(i)}</span>
                  {!on && i.bounced && i.bounced.length > 0 && <Bounced list={i.bounced} />}
                  {!on && canResume && i.state === 'paused' && (
                    <button className="lnk em-sres" type="button" disabled={pending} onClick={() => start(async () => {
                      const res = await resumeOutreachInbox(slug, i.id)
                      if (isError(res)) return setError(res.error)
                      router.refresh()
                    })}>Turn it back on</button>
                  )}
                </span>
                <span className={on ? 'st on' : 'st bad'}>{on ? 'On' : i.state === 'paused' ? 'Paused' : 'Not started'}</span>
              </li>
            )
          })}
        </ul>
      )}
      {error && <p role="alert" className="t2 em-rerr em-spad">{error}</p>}
    </section>
  )
}

function Safety({ spaceId, slug, emailOn, scheduled, sequences, readOnly, approvers, onTurnOn }: { spaceId: string; slug: string; emailOn: boolean; scheduled: number; sequences: number; readOnly: boolean; approvers: string | null; onTurnOn: () => void }) {
  const router = useRouter()
  const onoffId = useId()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const flip = async () => {
    if (readOnly || pending) return
    if (!emailOn) return onTurnOn()
    const yes = await askConfirm(turnOffQuestion(scheduled, sequences), { yes: 'Turn email off', no: 'Keep it on', danger: true })
    if (!yes) return
    start(async () => {
      const res = await setSpaceEmailEnabled(spaceId, slug, false, false)
      if (isError(res)) return setError(res.error)
      router.refresh()
    })
  }
  return (
    <section className="card open">
      <div className="f sb em-sch"><h2 className="h2">Safety</h2></div>
      <div className="rows em-srows">
        {approvers && (
          <div className="f em-srule">
            <span className="g"><span className="em-sk">Someone approves before an email goes out</span><span className="t2">{approvers} approves each one first</span></span>
            <span className="st on">Always on</span>
          </div>
        )}
        {EMAIL_SAFETY_RULES.map((r) => (
          <div key={r.title} className="f em-srule">
            <span className="g"><span className="em-sk">{r.title}</span><span className="t2">{r.detail}</span></span>
            <span className="st on">Always on</span>
          </div>
        ))}
        <div className="f em-srule">
          <span className="g"><span className="em-sk" id={onoffId}>Email is on for this Space</span><span className="t2">Turning this off stops everything, including sequences</span></span>
          <button className={emailOn ? 'sw on' : 'sw'} type="button" role="switch" aria-checked={emailOn} aria-labelledby={onoffId} disabled={readOnly || pending} onClick={() => void flip()} />
        </div>
      </div>
      {error && <p role="alert" className="t2 em-rerr em-spad">{error}</p>}
    </section>
  )
}

const LEFT_SHOWN = 20
const fmtDay = (iso: string) => {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: HOME_TZ }) : ''
}

/** PEOPLE WHO LEFT (EMAIL-239): the counts by what happened, by list and by month, then the people, filterable. */
function LeftOut({ list }: { list: EmailSettingsProps['leftOut'] }) {
  const [kind, setKind] = useState<LeftKind | 'all'>('all')
  const [all, setAll] = useState(false)
  const sum = leftSummary(list)
  const shown = list.filter((p) => kind === 'all' || leftKind(p.reason, p.isGlobal) === kind)
  const rows = all ? shown : shown.slice(0, LEFT_SHOWN)
  const peak = Math.max(1, ...sum.months.map((m) => m.total))
  return (
    <section className={list.length === 0 ? 'card open' : 'card open em-sleft'}>
      <div className="f sb em-sch"><h2 className="h2">People who left</h2><span className="t2">Never emailed again</span></div>
      {list.length === 0 ? <p className="t2 em-spad">Nobody has unsubscribed or bounced.</p> : (
        <>
          <dl className="em-sltot">
            {sum.byKind.map((k) => (
              <div key={k.kind} className="v em-g8"><dt className="t2">{LEFT_KIND_WORD[k.kind]}</dt><dd className="num">{k.count}</dd></div>
            ))}
          </dl>
          <p className="t2 em-spad">{leftTrendLine(sum)} Bounced and blocked addresses never chose to leave: the address failed, or it was blocked.</p>
          <div className="cols em-slcols">
            <div className="v em-g12">
              <h3 className="h3">Where they came from</h3>
              <table className="tbl">
                <thead><tr><th scope="col">List</th><th scope="col" className="r">Left</th><th scope="col" className="r">Unsubscribed</th></tr></thead>
                <tbody>
                  {sum.byList.map((l) => (
                    <tr key={l.list}><td>{LEFT_LIST_WORD[l.list]}</td><td className="r">{l.count}</td><td className="r">{l.unsubscribed}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="v em-g12">
              <h3 className="h3">By month</h3>
              <ul className="rows em-slmon" aria-label="People who left by month">
                {sum.months.map((m) => (
                  <li key={m.key} className="f em-g12">
                    <span className="t2 em-slm">{m.label}</span>
                    <span className="g em-slbar"><span className="em-slfill" style={{ width: `${Math.round((m.total / peak) * 100)}%` }} /></span>
                    <span className="t2 em-sln">{m.total}{m.counts.unsubscribed ? ` (${m.counts.unsubscribed} unsubscribed)` : ''}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="f w em-g8 em-spills" role="group" aria-label="Show">
            {(['all', ...sum.byKind.filter((k) => k.count > 0).map((k) => k.kind)] as const).map((k) => (
              <button key={k} type="button" className={kind === k ? 'pill on' : 'pill'} aria-pressed={kind === k} onClick={() => { setKind(k); setAll(false) }}>
                {k === 'all' ? `Everyone (${sum.total})` : LEFT_KIND_WORD[k]}
              </button>
            ))}
          </div>
          <ul className="rows em-srows">
            {rows.map((p) => (
              <li key={`${p.email}-${p.createdAt}`} className="f sb em-srule">
                <span className="v em-min0"><span className="t1 cut">{p.email}</span><span className="t2 cut">{LEFT_LIST_WORD[leftList(p.source)]}</span></span>
                <span className="v em-slr"><span className="t2">{leftLine(p)}</span><span className="t2">{fmtDay(p.createdAt)}</span></span>
              </li>
            ))}
          </ul>
          {shown.length > rows.length && (
            <div className="em-spad"><button className="lnk nb" type="button" onClick={() => setAll(true)}>Show all {shown.length}</button></div>
          )}
        </>
      )}
    </section>
  )
}

export function EmailSettingsScreen(p: EmailSettingsProps) {
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  const [turningOn, setTurningOn] = useState(false)
  const off = !p.emailOn && (
    <div className="note bad em-soff">
      <Icon name="alert" />
      <span className="g"><b>Email is off for this Space.</b> {emailOffLine(p.sequences)}</span>
      {!p.readOnly && !turningOn && <button className="btn ink sm" type="button" onClick={() => setTurningOn(true)}>Turn email back on</button>}
    </div>
  )
  const signOff = p.voice ? <SignOff slug={p.slug} voice={p.voice} readOnly={p.readOnly} onSave={setSaved} /> : null
  const body = (
    <>
      {off}
      {turningOn && !p.readOnly && <section className="card pad"><TurnOn spaceId={p.spaceId} slug={p.slug} onDone={() => setTurningOn(false)} /></section>}
      <div className="cols em-scols">
        <Look slug={p.slug} look={p.look} voice={p.voice} readOnly={p.readOnly} onSave={setSaved} />
        {p.inboxes && <Inboxes slug={p.slug} list={p.inboxes.list} canResume={p.inboxes.canResume} />}
        {p.sender ? <EmailSender {...p.sender}>{signOff}</EmailSender> : (
          <section className="card open"><div className="f sb em-sch"><h2 className="h2">Sender</h2></div><div className="v em-g20 em-spad"><p className="t2">Only the Space owner sets who emails come from.</p>{signOff}</div></section>
        )}
        <Safety spaceId={p.spaceId} slug={p.slug} emailOn={p.emailOn} scheduled={p.scheduled} sequences={p.sequences} readOnly={p.readOnly} approvers={p.approvers ?? null} onTurnOn={() => setTurningOn(true)} />
        <LeftOut list={p.leftOut} />
      </div>
    </>
  )
  return (
    <>
      <main className="main em-donly">
        <header className="head"><h1 className="h1">Email settings</h1><div className="f"><Saved state={saved} /></div></header>
        {body}
      </main>
      <main className="main em-ponly">
        <header className="f sb em-phead"><h1 className="h1">Settings</h1><Saved state={saved} /></header>
        <div className="em-pbody">{body}</div>
      </main>
    </>
  )
}
