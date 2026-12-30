'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { duplicateSpaceCampaign } from '@/lib/spaces/campaigns-actions'
import { followUpSpaceEmail } from '@/lib/spaces/email-editor-actions'
import { draftEmailFromAsk } from '@/lib/spaces/email-ask-actions'
import { NUDGE_FIRST_NAME, nudgeNotes } from '@/lib/spaces/email-result-core'
import { useSendQueue } from './send-queue'
import { startSpaceConversationAction } from '@/app/(main)/spaces/[slug]/crm/conversations-actions'
import { useDialogFocusTrap } from '@/components/ui/use-dialog-focus-trap'
import { KitInput, KitTextarea } from './kit-field'
import { RecipientReportPanel } from './recipient-report'
import { useIsPhone } from './use-phone'
import { emailResultHref, emailTabHref, emailWriteHref } from '@/lib/spaces/email-app-core'
import { personInitials } from '@/lib/spaces/email-audiences-core'
import type { EmailResultView, ResultPerson } from '@/lib/spaces/email-result'
import type { SendingHealth } from '@/lib/spaces/email-health-core'
import { Icon } from './icons'

// RESULTS (EMAIL-197, canvas D8 "All results" / "Results of one email", P8h / P8). Results lead with what emails
// brought (RSVPs, Circle joins, purchases and bookings), then clicks and replies. Opens are never the headline:
// Apple Mail opens every email, so that number runs high.

export interface ResultsListRow {
  key: string
  subject: string
  line: string
  brought: number
  clicked: number | null
  replied: number | null
}

const fmt = (n: number | null) => (n === null ? '' : n.toLocaleString('en-US'))
const OPENS_NOTE = 'We do not lead with opens. Apple Mail opens every email to protect privacy, so that number runs high.'

function rowHref(slug: string, key: string) {
  return key === 'automatic' ? emailTabHref(slug, 'sequences') : emailResultHref(slug, key)
}

function phoneLine(r: ResultsListRow): string {
  const parts = [r.brought ? `${fmt(r.brought)} signed up` : '', r.clicked ? `${fmt(r.clicked)} clicked` : '', r.replied ? `${fmt(r.replied)} replied` : '']
  return parts.filter(Boolean).slice(0, 2).join(', ') || 'Nothing yet'
}

export function ResultsScreen({ slug, rows, totals, health }: { slug: string; rows: ResultsListRow[]; totals: { brought: number; clicked: number; replied: number | null }; health?: SendingHealth | null }) {
  // EMAIL-206: the Space's sending health (complaints against the 0.1% line), under the list.
  const healthNote = health ? <p className={health.warn ? 'note bad' : 'note'} role={health.warn ? 'alert' : undefined}><Icon name={health.warn ? 'alert' : 'shield'} /><span>{health.line}</span></p> : null
  const empty = (
    <section className="card em-empty">
      <div className="v em-err">
        <span className="ic"><Icon name="chart" /></span>
        <h2 className="h2">Nothing sent yet</h2>
        <p>When an email goes out, what it brought shows up here: who said yes, joined or bought, then who clicked and replied.</p>
        <div className="f w"><Link className="btn ink" href={emailWriteHref(slug)}><Icon name="plus" />New email</Link></div>
      </div>
    </section>
  )
  return (
    <>
      <main className="main em-donly">
        <header className="head">
          <div className="v em-g12"><h1 className="h1">Results</h1><p>What your emails led to.</p></div>
        </header>
        {rows.length === 0 ? empty : (
          <>
            <dl className="card em-rtot">
              <div className="v em-g12"><dt className="t2">Signed up, joined or bought</dt><dd className="num">{fmt(totals.brought)}</dd></div>
              <div className="v em-g12"><dt className="t2">Clicked</dt><dd className="num">{fmt(totals.clicked)}</dd></div>
              {totals.replied !== null && <div className="v em-g12"><dt className="t2">Replied</dt><dd className="num">{fmt(totals.replied)}</dd></div>}
            </dl>
            <div className="card open tw">
              <table className="tbl">
                <thead>
                  <tr>
                    <th scope="col" className="em-c46">Email or sequence</th>
                    <th scope="col" className="r em-c14">Signed up</th>
                    <th scope="col" className="r em-c12">Clicked</th>
                    <th scope="col" className="r em-c12">Replied</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.key}>
                      <th scope="row">
                        <Link href={rowHref(slug, r.key)} className="em-blk2">
                          <span className="t1 em-blk2">{r.subject}</span>
                          <span className="t2">{r.line}</span>
                        </Link>
                      </th>
                      <td className="r">{fmt(r.brought)}</td>
                      <td className="r">{fmt(r.clicked)}</td>
                      <td className="r">{fmt(r.replied)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {healthNote}
          </>
        )}
      </main>
      <main className="main em-ponly">
        <header className="f sb em-phead"><h1 className="h1">Results</h1></header>
        <div className="em-pbody">
          {rows.length === 0 ? empty : (
            <>
              <dl className="card em-rptot">
                <div><dd className="num">{fmt(totals.brought)}</dd><dt className="t2">Signed up</dt></div>
                <div><dd className="num">{fmt(totals.clicked)}</dd><dt className="t2">Clicked</dt></div>
                {totals.replied !== null && <div><dd className="num">{fmt(totals.replied)}</dd><dt className="t2">Replied</dt></div>}
              </dl>
              <h2 className="h3">By email</h2>
              {rows.map((r) => (
                <Link key={r.key} className="card row em-rprow" href={rowHref(slug, r.key)}>
                  <span className="g v em-g8"><span className="t1 cut">{r.subject}</span><span className="t2 cut">{phoneLine(r)}</span></span>
                  <Icon name="chevright" />
                </Link>
              ))}
              {healthNote}
            </>
          )}
        </div>
      </main>
    </>
  )
}

type PeopleTab = 'clicked' | 'replied' | 'quiet' | 'bounced'
const TAB_WORD: Record<PeopleTab, string> = { clicked: 'Clicked', replied: 'Replied', quiet: 'Did not click', bounced: 'Bounced' }
const NONE: Record<PeopleTab, string> = { clicked: 'Nobody has clicked yet.', replied: 'Nobody has replied yet.', quiet: 'Everyone it reached clicked.', bounced: 'Nothing bounced.' }

/** EMAIL-221 (D8c / P8d): who did what. Pick a link above and the Clicked list shows that link's people. Message
 *  opens a reply's conversation, or writes a one-to-one note to anyone else. */
function People({ view, slug, link, clearLink, onMessage, onEmailThese, canFollowUp, phone }: {
  view: EmailResultView; slug: string; link: string | null; clearLink: () => void; onMessage: ((p: ResultPerson) => void) | null
  onEmailThese: () => void; canFollowUp: boolean; phone?: boolean
}) {
  const [tab, setTab] = useState<PeopleTab>('clicked')
  const tabs = (Object.keys(TAB_WORD) as PeopleTab[]).filter((t) => t !== 'replied' || view.people.replied !== null)
  const shown = link && tab === 'clicked'
  const all: ResultPerson[] = (tab === 'replied' ? view.people.replied : view.people[tab]) ?? []
  const list = shown ? all.filter((p) => (p.links ?? []).includes(link)) : all
  const linkCount = link ? view.links.find((l) => l.label === link)?.count ?? list.length : 0
  return (
    <>
      <section className="card open em-rpeople" aria-label="Who it reached">
        <div className={phone ? 'f em-ptabs' : 'f w em-g12 em-rpills'} role="group" aria-label="Show">
          {tabs.map((t) => (
            <button key={t} type="button" className={tab === t ? 'pill on' : 'pill'} aria-pressed={tab === t} onClick={() => setTab(t)}>{TAB_WORD[t]}</button>
          ))}
        </div>
        {shown && (
          <div className="f em-rlinknote">
            <div className="note" role="status"><span className="g">{phone ? `${fmt(linkCount)} ${linkCount === 1 ? 'person' : 'people'} clicked` : `Showing ${fmt(linkCount)} ${linkCount === 1 ? 'person' : 'people'} who clicked`} <b>{link}</b></span><button className="lnk nb" type="button" onClick={clearLink}>Show all</button></div>
          </div>
        )}
        {list.length === 0 ? (
          <p className="t2 em-rnone">{NONE[tab]}</p>
        ) : (
          <ul className="rows em-rlist">
            {list.map((p) => {
              const who = p.name ?? p.email
              const message = p.conversationId
                ? <Link className={phone ? 'ib t' : 'btn sm'} href={`/spaces/${slug}/email/messages/${p.conversationId}`} aria-label={phone ? `Message ${who}` : undefined}>{phone ? <Icon name="chat" /> : 'Message'}</Link>
                : onMessage && tab !== 'bounced'
                  ? <button className={phone ? 'ib t' : 'btn sm'} type="button" onClick={() => onMessage(p)} aria-label={phone ? `Message ${who}` : undefined}>{phone ? <Icon name="chat" /> : 'Message'}</button>
                  : null
              return (
                <li key={p.email} className="f">
                  <span className="av" aria-hidden="true">{personInitials(p.name, p.email)}</span>
                  <span className="g em-min0"><span className="t1 em-blk2 cut">{who}</span><span className="t2 cut em-blk2">{p.what}</span></span>
                  {message}
                </li>
              )
            })}
          </ul>
        )}
      </section>
      {shown && canFollowUp && linkCount > 0 && !phone && (
        <div><button className="btn ink" type="button" onClick={onEmailThese}>Email these {fmt(linkCount)} {linkCount === 1 ? 'person' : 'people'}</button></div>
      )}
    </>
  )
}

/** Where people clicked (D8 / D8c): each link with how many people clicked it. Pick one to see who. */
function Links({ view, link, pick }: { view: EmailResultView; link: string | null; pick: (l: string | null) => void }) {
  return (
    <section className="card open em-rlinks">
      <div className="f sb em-rch"><h2 className="h2">Where people clicked</h2>{view.links.length > 0 && <span className="t2">Tap a link to see who</span>}</div>
      {view.links.length === 0 ? (
        <div className="v em-err em-rnoclick">
          <span className="ic"><Icon name="clock" /></span>
          <h3 className="h2">{view.sending ? 'It is going out now' : 'No clicks yet'}</h3>
          <p>Most clicks come in the first day. Replies show up in Messages as they arrive.</p>
        </div>
      ) : (
        <>
        {view.mapHtml && (
          <div className="sand em-rmap">
            <iframe className="em-rmapf" title={`${view.subject}, with how many people clicked each link`} sandbox="" srcDoc={view.mapHtml} loading="lazy" />
          </div>
        )}
        <ul className="rows em-rlist">
          {view.links.map((l) => (
            <li key={l.label}>
              <button type="button" className={link === l.label ? 'f sb em-rlinkrow on' : 'f sb em-rlinkrow'} aria-pressed={link === l.label} onClick={() => pick(link === l.label ? null : l.label)}>
                <span className="t1 em-min0 cut">{l.label}</span>
                <span className="em-rbadge">{fmt(l.count)}</span>
              </button>
            </li>
          ))}
        </ul>
        </>
      )}
    </section>
  )
}

/** EMAIL-221 (D8d dialog / P8e sheet): send it again to the people who did not click, under a fresh subject. It only
 *  makes a draft, which opens in the writer; nothing sends from here. */
function ResendDialog({ view, phone, busy, error, onMake, onClose }: { view: EmailResultView; phone: boolean; busy: boolean; error: string | null; onMake: (subject: string) => void; onClose: () => void }) {
  const panel = useRef<HTMLElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const [subject, setSubject] = useState(`In case you missed it: ${view.subject}`.slice(0, 200))
  useDialogFocusTrap(true, panel)
  useEffect(() => {
    field.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const n = view.quietCount
  const words = <>This makes a new draft for <b>{fmt(n)} {n === 1 ? 'person' : 'people'}</b>{phone ? ' who did not click' : ''}. The {fmt(view.clicked)} who clicked are left out, and so is anyone who unsubscribed or bounced. A fresh subject helps.</>
  const form = (
    <form className="v em-g20" onSubmit={(e) => { e.preventDefault(); if (subject.trim()) onMake(subject.trim()) }}>
      <p>{words}</p>
      <label className="v em-g12"><span className="lab">New subject</span><KitInput ref={field} className="in" type="text" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} /></label>
      {error && <p role="alert" className="t2 em-rerr">{error}</p>}
      {phone ? (
        <button className="btn ink lg full" type="submit" disabled={busy || !subject.trim() || n === 0}>{busy ? 'Making the draft' : 'Make the draft'}</button>
      ) : (
        <div className="f em-rsend">
          <button className="btn" type="button" onClick={onClose}>Cancel</button>
          <button className="btn ink" type="submit" disabled={busy || !subject.trim() || n === 0}>{busy ? 'Making the draft' : 'Make the draft'}</button>
        </div>
      )}
    </form>
  )
  if (phone) {
    return (
      <div className="em-sheet">
        <div className="scrim" onClick={onClose} aria-hidden="true" />
        <section ref={panel} className="sheet" role="dialog" aria-modal="true" aria-label="Send it again">
          <span className="grab" aria-hidden="true" />
          <header className="f sb"><h2 className="h2">Send it again</h2><button className="ib t" type="button" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
          <div className="v em-rsheet">{form}</div>
          <div className="em-gap" />
        </section>
      </div>
    )
  }
  return (
    <div className="scrim em-rscrim em-rcenter" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section ref={panel} className="em-rdialog" role="dialog" aria-modal="true" aria-labelledby="em-resend-title">
        <h2 className="h2 em-rdh" id="em-resend-title">Send it again to people who did not click</h2>
        {form}
      </section>
    </div>
  )
}

/** EMAIL-221 (D8 / P8d "Message"): a one-to-one note to someone this email reached. It starts a conversation that
 *  lands in Messages, through the inbox's own gates (consent, mutes, the Space's sender). */
function MessageSheet({ slug, person, onClose, onSent }: { slug: string; person: ResultPerson; onClose: () => void; onSent: (ref: string) => void }) {
  const panel = useRef<HTMLElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, start] = useTransition()
  useDialogFocusTrap(true, panel)
  useEffect(() => {
    field.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const who = person.name ?? person.email
  const send = () => start(async () => {
    setError(null)
    const res = await startSpaceConversationAction(slug, { email: person.email, subject, body })
    if ('error' in res) return setError(res.error)
    onSent(res.data.ref)
  })
  return (
    <div className="em-sheet em-rmsg">
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <section ref={panel} className="sheet" role="dialog" aria-modal="true" aria-label={`Message ${who}`}>
        <span className="grab" aria-hidden="true" />
        <header className="f sb"><h2 className="h2">Message {who}</h2><button className="ib t" type="button" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
        <form className="v em-g20 em-rsheet" onSubmit={(e) => { e.preventDefault(); send() }}>
          <p className="t2">Just to them. Their reply comes back to Messages.</p>
          <label className="v em-g12"><span className="lab">Subject</span><KitInput ref={field} className="in" type="text" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} /></label>
          <label className="v em-g12"><span className="lab">Message</span><KitTextarea className="in em-rmsgbody" rows={5} value={body} onChange={(e) => setBody(e.target.value)} /></label>
          {error && <p role="alert" className="t2 em-rerr">{error}</p>}
          <button className="btn ink lg full" type="submit" disabled={busy || !subject.trim() || !body.trim()}>{busy ? 'Sending' : `Send to ${who}`}</button>
        </form>
        <div className="em-gap" />
      </section>
    </div>
  )
}

/** The note with its first name drawn as a token, the way the canvas shows a merge field (S6b). */
function NoteWords({ text }: { text: string }) {
  const parts = text.split(NUDGE_FIRST_NAME)
  return <p className="mp em-rnote">{parts.map((p, i) => <span key={i}>{i > 0 && <span className="tok">first name</span>}{p}</span>)}</p>
}

/** EMAIL-235 (canvas S6b "The nudge, already written"): a short note to the people who clicked and have not booked or
 *  said yes, already written. Shorter and Warmer swap the words, Try again moves to the next note. Send to N people
 *  makes the follow-up and hands it to the frame's 10 second undo (the same send Review makes, every gate on the
 *  server); Edit first opens it in the writer. */
function NudgeSheet({ view, phone, busy, error, onSend, onEdit, onClose }: {
  view: EmailResultView; phone: boolean; busy: boolean; error: string | null
  onSend: (body: string) => void; onEdit: (body: string) => void; onClose: () => void
}) {
  const panel = useRef<HTMLElement>(null)
  const notes = nudgeNotes(view.subject)
  const [text, setText] = useState(notes.note[0])
  const [turn, setTurn] = useState(0)
  useDialogFocusTrap(true, panel)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const n = view.almost?.count ?? 0
  const people = `${fmt(n)} ${n === 1 ? 'person' : 'people'}`
  const again = () => { const next = (turn + 1) % notes.note.length; setTurn(next); setText(notes.note[next]) }
  const body = (
    <div className="v em-g20">
      <p className="t2 em-rnudgesub">They clicked, and have not booked or said yes.</p>
      <div className="prop v em-g16">
        <NoteWords text={text} />
        <div className="f w em-g12">
          <button className="btn" type="button" onClick={() => setText(notes.shorter)} disabled={busy}>Shorter</button>
          <button className="btn" type="button" onClick={() => setText(notes.warmer)} disabled={busy}>Warmer</button>
          <button className="btn txt" type="button" onClick={again} disabled={busy}>Try again</button>
        </div>
      </div>
      {error && <p role="alert" className="t2 em-rerr">{error}</p>}
      <button className="btn ink lg full" type="button" onClick={() => onSend(text)} disabled={busy || n === 0}><Icon name="send" />{busy ? 'Getting it ready' : `Send to ${people}`}</button>
      <button className="btn lg full" type="button" onClick={() => onEdit(text)} disabled={busy || n === 0}>Edit first</button>
    </div>
  )
  if (phone) {
    return (
      <div className="em-sheet">
        <div className="scrim" onClick={onClose} aria-hidden="true" />
        <section ref={panel} className="sheet" role="dialog" aria-modal="true" aria-label={`A nudge for ${people}`}>
          <span className="grab" aria-hidden="true" />
          <header className="f sb"><h2 className="h2">A nudge for {people}</h2><button className="ib t" type="button" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
          <div className="v em-rsheet">{body}</div>
          <div className="em-gap" />
        </section>
      </div>
    )
  }
  return (
    <div className="scrim em-rscrim em-rcenter" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section ref={panel} className="em-rdialog" role="dialog" aria-modal="true" aria-labelledby="em-nudge-title">
        <div className="f sb"><h2 className="h2 em-rdh" id="em-nudge-title">A nudge for {people}</h2><button className="ib t" type="button" aria-label="Close" onClick={onClose}><Icon name="close" /></button></div>
        {body}
      </section>
    </div>
  )
}

export function EmailResultScreen({ spaceId, slug, view, readOnly, canFollowUp, vera = false }: { spaceId: string; slug: string; view: EmailResultView; readOnly: boolean; canFollowUp: boolean; vera?: boolean }) {
  const router = useRouter()
  const queue = useSendQueue()
  const [nudging, setNudging] = useState(false)
  const phone = useIsPhone()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [resend, setResend] = useState(false)
  const [messaging, setMessaging] = useState<ResultPerson | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const follow = canFollowUp && !readOnly
  const duplicate = () => start(async () => {
    const res = await duplicateSpaceCampaign(spaceId, slug, view.id)
    if ('error' in res) return setError(res.error)
    router.push(emailWriteHref(slug, { edit: res.data.id }))
  })
  const followUp = (input: { who: 'quiet' | 'clicked' | 'almost'; link: string | null; subject: string; copy: boolean; body?: string }) => start(async () => {
    setError(null)
    const res = await followUpSpaceEmail(spaceId, slug, view.id, input)
    if ('error' in res) return setError(res.error)
    router.push(emailWriteHref(slug, { edit: res.data.id }))
  })
  const emailThese = () => link && followUp({ who: 'clicked', link, subject: view.subject, copy: false })
  // EMAIL-235 (S6 / S6b): the nudge, once the email is past its first day and someone clicked without booking.
  const almost = !view.early.yes && follow && view.almost ? view.almost.count : 0
  const nudgeSubject = view.subject
  const nudgeEdit = (body: string) => followUp({ who: 'almost', link: null, subject: nudgeSubject, copy: false, body })
  const nudgeSend = (body: string) => start(async () => {
    setError(null)
    const res = await followUpSpaceEmail(spaceId, slug, view.id, { who: 'almost', link: null, subject: nudgeSubject, copy: false, body })
    if ('error' in res) return setError(res.error)
    setNudging(false)
    if (!queue) return router.push(emailWriteHref(slug, { edit: res.data.id }))
    queue.holdSend({ spaceId, slug, id: res.data.id, words: `Sending to ${fmt(almost)} ${almost === 1 ? 'person' : 'people'}` })
  })
  // EMAIL-235 (S6c): it did not bring much, so ask Vera for another angle on the same thing.
  const angle = () => start(async () => {
    setError(null)
    const ask = `A new angle on my email "${view.subject}". It reached ${view.reached} people, ${view.clicked} clicked and nobody booked or said yes. Write a shorter, warmer email about the same thing with a different opening.`
    const res = await draftEmailFromAsk(spaceId, ask)
    if ('error' in res) return setError(res.error)
    router.push(emailWriteHref(slug, { edit: res.data.id }))
  })
  const total = view.brought.rsvps + view.brought.joins + view.brought.bought
  const quiet = !view.early.yes && total === 0 && view.reached > 0
  const onMessage = readOnly ? null : (p: ResultPerson) => setMessaging(p)
  const brought = (
    <dl className="em-rbig">
      <div className="v"><dd className="num">{fmt(view.brought.rsvps)}</dd><dt>Said yes to an event</dt></div>
      <div className="v"><dd className="num">{fmt(view.brought.joins)}</dd><dt>Joined a Circle</dt></div>
      <div className="v"><dd className="num">{fmt(view.brought.bought)}</dd><dt>Bought or booked</dt></div>
    </dl>
  )
  const early = (
    <section className="card em-rearly" aria-label="What it brought">
      <div className="v em-err">
        <span className="ic"><Icon name="clock" /></span>
        <h2 className="h2">Give it a day</h2>
        <p>{view.early.line} RSVPs and bookings show up here as they happen.</p>
      </div>
    </section>
  )
  const quietCard = (
    <section className="card v em-rquiet" aria-label="What it brought">
      <h2 className="h2">Nobody booked from this one</h2>
      <p>{fmt(view.clicked)} of {fmt(view.reached)} {view.reached === 1 ? 'person' : 'people'} clicked. A smaller group may do better.</p>
      {!readOnly && <button className="btn full" type="button" onClick={duplicate} disabled={pending}>Try it with a smaller group</button>}
    </section>
  )
  const small = [
    { k: 'Clicked', v: view.clicked as number | null },
    { k: 'Replied', v: view.replied },
    { k: 'Sent to', v: view.reached },
    { k: 'Delivered', v: view.delivered },
    { k: 'Bounced', v: view.bounced },
  ].filter((x) => x.v !== null)
  const smallList = (
    <dl className="em-rsmall">
      {small.map((x) => <div key={x.k} className="v"><dt className="t2">{x.k}</dt><dd className="t1">{fmt(x.v)}</dd></div>)}
    </dl>
  )
  const people = (ph: boolean) => <People view={view} slug={slug} link={link} clearLink={() => setLink(null)} onMessage={onMessage} onEmailThese={emailThese} canFollowUp={follow} phone={ph} />
  const linkCount = link ? view.links.find((l) => l.label === link)?.count ?? 0 : 0
  return (
    <>
      <main className="main em-donly" aria-busy={pending}>
        <header className="head">
          <div className="v em-g12">
            <Link className="t2 lnk em-self" href={emailTabHref(slug, 'results')}>All results</Link>
            <h1 className="h1">{view.subject}</h1>
            <p>{view.sentLine}</p>
          </div>
          {!readOnly && (
            <div className="f">
              <button className="btn" type="button" onClick={duplicate} disabled={pending}><Icon name="copy" />Duplicate</button>
              {follow && !view.sending && <button className="btn" type="button" onClick={() => setResend(true)} disabled={pending}><Icon name="send" />Resend</button>}
              {almost > 0 && <button className="btn ink" type="button" onClick={() => { setError(null); setNudging(true) }} disabled={pending}><Icon name="send" />Nudge the {fmt(almost)} who almost booked</button>}
              {quiet && vera && <button className="btn pa" type="button" onClick={angle} disabled={pending}><Icon name="sparkle" />Ask Vera for another angle</button>}
            </div>
          )}
        </header>
        {error && !resend && <p role="alert" className="t2 em-rerr">{error}</p>}
        {view.early.yes || quiet ? (
          <>
            {view.early.yes ? early : quietCard}
            <section className="card em-rbrought" aria-label="Clicks and replies">{smallList}</section>
          </>
        ) : (
          <section className="card em-rbrought" aria-label="What it brought">
            <h2 className="h2">What it brought</h2>
            {brought}
            {smallList}
            <p className="t2">Counted when someone acts within 7 days of clicking.</p>
          </section>
        )}
        <div className="cols em-rcols">
          <Links view={view} link={link} pick={setLink} />
          <div className="v em-g40">
            {people(false)}
            {!readOnly && !phone && <RecipientReportPanel key={spaceId + view.id} slug={slug} spaceId={spaceId} campaignId={view.id} />}
            <p className="t2">{OPENS_NOTE}</p>
          </div>
        </div>
      </main>
      <main className="ph em-ph em-ponly">
        <header className="bar">
          <Link className="ib t" href={emailTabHref(slug, 'results')} aria-label="Back"><Icon name="back" /></Link>
          <div className="g"><h1 className="t1 cut em-pedt">{view.subject}</h1><span className="t2 cut em-blk2" role="status">{link ? 'Tap to message someone' : view.sentLine}</span></div>
        </header>
        <div className="body em-rpbody">
          {view.early.yes ? early : quiet ? quietCard : <section className="card v em-rpbrought"><h2 className="h2">What it brought</h2>{brought}<p className="t2">Counted when someone acts within 7 days of clicking.</p></section>}
          <section className="card"><dl className="rows em-rpsmall">{small.map((x) => <div key={x.k} className="f sb"><dt>{x.k}</dt><dd className="t1">{fmt(x.v)}</dd></div>)}</dl></section>
          <Links view={view} link={link} pick={setLink} />
          {people(true)}
          {!readOnly && phone && <RecipientReportPanel key={spaceId + view.id} slug={slug} spaceId={spaceId} campaignId={view.id} />}
          <p className="t2">{OPENS_NOTE}</p>
        </div>
        {!readOnly && (
          <div className="bot">
            {link && follow && linkCount > 0
              ? <button className="btn ink lg full" type="button" onClick={emailThese} disabled={pending}>Email these {fmt(linkCount)} {linkCount === 1 ? 'person' : 'people'}</button>
              : almost > 0
                ? <button className="btn ink lg full" type="button" onClick={() => { setError(null); setNudging(true) }} disabled={pending}><Icon name="send" />Nudge the {fmt(almost)} who almost booked</button>
              : quiet && vera
                ? <button className="btn pa lg full" type="button" onClick={angle} disabled={pending}><Icon name="sparkle" />Ask Vera for another angle</button>
              : follow && !view.sending
                ? <button className="btn full" type="button" onClick={() => setResend(true)} disabled={pending}>Resend to people who did not click</button>
                : <button className="btn full" type="button" onClick={duplicate} disabled={pending}><Icon name="copy" />Duplicate this email</button>}
          </div>
        )}
      </main>
      {resend && <ResendDialog view={view} phone={phone} busy={pending} error={error} onClose={() => { setResend(false); setError(null) }} onMake={(subject) => followUp({ who: 'quiet', link: null, subject, copy: true })} />}
      {nudging && <NudgeSheet view={view} phone={phone} busy={pending} error={error} onClose={() => { setNudging(false); setError(null) }} onSend={nudgeSend} onEdit={nudgeEdit} />}
      {messaging && <MessageSheet slug={slug} person={messaging} onClose={() => setMessaging(null)} onSent={() => { setToast(`Sent to ${messaging.name ?? messaging.email}. Their reply comes to Messages.`); setMessaging(null) }} />}
      {toast && <div className="toast em-rtoast" role="status"><span className="g">{toast}</span><button className="lnk nb" type="button" onClick={() => setToast(null)}>OK</button></div>}
    </>
  )
}
