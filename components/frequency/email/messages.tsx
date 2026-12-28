'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { isError } from '@/lib/action-result'
import { MESSAGE_FILTERS, MESSAGE_KIND_LABEL, filterMessages, waitingLine, type MessageFilter, type MessageKind, type MessageRow } from '@/lib/comms/messages-core'
import type { EmailThreadView } from '@/lib/spaces/email-messages'
import {
  sendSpaceConversationReplyAction,
  sendSpaceLiveChatReplyAction,
  writeSpaceConversationReplyAction,
} from '@/app/(main)/spaces/[slug]/crm/conversations-actions'
import { Icon, type EmailIconName } from './icons'
import { KitInput } from './kit-field'

// MESSAGES IN THE EMAIL APP (EMAIL-219, canvas S5 One inbox with S5b Waiting, S5c All caught up, S5e Sent; S5a / S5d
// an open message with Vera's draft or "This one is yours"; P9 one-to-one reply with P9b ready and P9d failed). One
// list for every email reply, site chat, contact form and booking; a row opens the conversation here, where a reply
// goes through the inbox's own gated actions. Canvas class names; no hex, no em dashes, 44px targets.

const KIND_ICON: Record<MessageKind, EmailIconName> = {
  email: 'mail', chat: 'chat', form: 'doc', question: 'chat', message: 'chat', booking: 'calendar',
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?'

function shortWhen(iso: string, nowMs: number): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const age = nowMs - d.getTime()
  if (age >= 0 && age < 60_000) return 'now'
  if (age >= 0 && age < 86_400_000 && new Date(nowMs).toDateString() === d.toDateString()) {
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?(AM|PM)$/, '')
  }
  if (age >= 0 && age < 6 * 86_400_000) return d.toLocaleDateString('en-US', { weekday: 'short' })
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function stamp(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

/** S5: the list, with the five filters as pills. */
export function MessagesScreen({ slug, rows }: { slug: string; rows: MessageRow[] }) {
  const [filter, setFilter] = useState<MessageFilter>('all')
  const [nowMs] = useState(() => Date.now())
  const shown = useMemo(() => filterMessages(rows, filter), [rows, filter])
  const status = waitingLine(rows)
  const pills = (
    <div className="f em-mpills" role="group" aria-label="Show">
      {MESSAGE_FILTERS.map((f) => (
        <button key={f.value} type="button" className={filter === f.value ? 'pill on' : 'pill'} aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
          {f.label}
        </button>
      ))}
    </div>
  )
  const list = shown.length === 0 ? (
    <section className="card">
      <div className="v em-err">
        <span className="ic"><Icon name="check" /></span>
        <h2 className="h2">{filter === 'waiting' || rows.length > 0 ? 'You are all caught up' : 'No messages yet'}</h2>
        <p>{filter === 'waiting' || rows.length > 0 ? 'Everyone who wrote has an answer.' : 'Email replies, site chats, contact forms and bookings land here.'}</p>
        {filter !== 'all' && <div className="f w"><button className="btn" type="button" onClick={() => setFilter('all')}>See all messages</button></div>}
      </div>
    </section>
  ) : (
    <section className="card">
      <ul className="rows">
        {shown.map((r) => (
          <li key={r.key}>
            <Link className="row em-mrow" href={r.href}>
              <span className="av">{r.kind === 'chat' && r.name === 'Website visitor' ? <Icon name="person" /> : initials(r.name)}</span>
              <span className="g v em-g6">
                <span className="f sb em-g12"><span className="t1 cut">{r.name}</span><span className="t2 nb">{shortWhen(r.at, nowMs)}</span></span>
                <span className="kicker em-mkick"><Icon name={KIND_ICON[r.kind]} />{MESSAGE_KIND_LABEL[r.kind]}</span>
                <span className={r.waiting ? 'cut em-mline em-mwait' : 'cut em-mline'}>{r.line}</span>
                {r.waiting && <span className="f em-mready"><span className="orb s em-morb" aria-hidden="true" />Waiting for you</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
  return (
    <>
      <main className="main em-donly">
        <header className="head">
          <div className="v em-g12">
            <h1 className="h1">Messages</h1>
            <p role="status">{status}</p>
          </div>
        </header>
        <div className="v em-mdesk">{pills}{list}</div>
      </main>
      <main className="ph em-ph gr em-ponly">
        <header className="bar">
          <Link className="ib t" href={`/spaces/${slug}/email`} aria-label="Back"><Icon name="back" /></Link>
          <div className="g"><h1 className="t1 cut em-pedt">Messages</h1><span className="t2 cut em-blk2" role="status">{status}</span></div>
        </header>
        {pills}
        <div className="body em-mbody">{list}</div>
      </main>
    </>
  )
}

type Vera =
  | { step: 'idle' }
  | { step: 'ready'; body: string }
  | { step: 'yours'; why: string }
  | { step: 'failed'; message: string }

/** S5a / S5d / P9: one conversation, Vera's drafted reply when one is owed, and the reply box. */
export function MessageThreadScreen({ slug, thread, readOnly, vera }: { slug: string; thread: EmailThreadView; readOnly: boolean; vera: boolean }) {
  const router = useRouter()
  const [text, setText] = useState('')
  const [draft, setDraft] = useState<Vera>({ step: 'idle' })
  const [pending, start] = useTransition()
  const [sent, setSent] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const box = useRef<HTMLInputElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const back = `/spaces/${slug}/email/messages`
  const canVera = vera && !readOnly && thread.replyBy === 'email' && thread.waiting
  const first = thread.name.split(/\s+/)[0]

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [thread.messages.length])
  useEffect(() => {
    if (!sent) return
    const t = setTimeout(() => setSent(false), 6000)
    return () => clearTimeout(t)
  }, [sent])

  const ask = () => start(async () => {
    const res = await writeSpaceConversationReplyAction(slug, thread.id)
    if (isError(res)) return setDraft({ step: 'failed', message: res.error })
    setDraft(res.data.kind === 'ready' ? { step: 'ready', body: res.data.body } : { step: 'yours', why: res.data.why })
  })

  const send = (body: string) => {
    const words = body.trim()
    if (!words || readOnly || !thread.replyBy) return
    setFailed(null)
    start(async () => {
      const res = thread.replyBy === 'chat'
        ? await sendSpaceLiveChatReplyAction(slug, { conversationId: thread.id, body: words })
        : await sendSpaceConversationReplyAction(slug, { conversationId: thread.id, body: words })
      if ('error' in res) {
        setText(words)
        setFailed(res.error)
        return
      }
      setText('')
      setDraft({ step: 'idle' })
      setSent(true)
      router.refresh()
    })
  }

  const use = (body: string) => {
    setText(body)
    setDraft({ step: 'idle' })
    setTimeout(() => box.current?.focus(), 0)
  }

  const proposal = draft.step === 'ready' ? (
    <div className="prop v em-mprop" role="status">
      <div className="f em-g14"><span className="orb s" aria-hidden="true" /><span className="lab">Vera drafted a reply</span></div>
      <p className="em-mstrong em-pre">{draft.body}</p>
      <p className="t2">From your page, services and open times. Nothing sends until you tap.</p>
      <div className="f w em-g12">
        <button className="btn pa" type="button" disabled={pending} onClick={() => send(draft.body)}><Icon name="send" />Send it</button>
        <button className="btn" type="button" disabled={pending} onClick={() => use(draft.body)}>Edit</button>
        <button className="btn txt" type="button" disabled={pending} onClick={ask}>Try again</button>
      </div>
    </div>
  ) : draft.step === 'yours' ? (
    <div className="prop v em-mprop" role="status">
      <div className="f em-g14"><span className="orb s" aria-hidden="true" /><span className="lab">This one is yours</span></div>
      <p className="em-mstrong">{draft.why}</p>
      <div className="f w em-g12"><button className="btn" type="button" onClick={() => box.current?.focus()}>Write it myself</button></div>
    </div>
  ) : canVera ? (
    <div className="f em-mask">
      <button className="btn" type="button" disabled={pending} onClick={ask}><Icon name="sparkle" />{pending ? 'Vera is writing' : 'Ask Vera for a reply'}</button>
      {draft.step === 'failed' && <span role="alert" className="t2 em-rerr">{draft.message}</span>}
    </div>
  ) : null

  const talk = (
    <>
      {thread.messages.length === 0 && <p className="t2">No words yet.</p>}
      {thread.messages.map((m) => (
        <div key={m.id} className={m.mine ? 'v em-mme' : 'v em-mthem'}>
          <p className={m.mine ? 'bub me em-pre' : 'bub em-pre'}>{m.body}</p>
          <span className="t2 em-mat">{[stamp(m.at), m.how].filter(Boolean).join('. ')}</span>
        </div>
      ))}
      {failed && (
        <div className="v em-mme">
          <p className="note bad" role="alert"><Icon name="alert" /><span className="g"><b>Not sent.</b> {failed}</span><button className="lnk nb" type="button" onClick={() => send(text)}>Try again</button></p>
        </div>
      )}
      {proposal}
      <div ref={end} />
    </>
  )

  const composer = readOnly ? null : thread.replyBy ? (
    <form className="f em-mform" onSubmit={(e) => { e.preventDefault(); send(text) }}>
      <label className="in g em-min">
        <KitInput ref={box} type="text" aria-label={`Reply to ${first}`} placeholder={`Reply to ${first}`} value={text} onChange={(e) => setText(e.target.value)} disabled={pending} />
      </label>
      <button className="ib t em-msend" type="submit" aria-label="Send" disabled={pending || !text.trim()}><Icon name="send" /></button>
    </form>
  ) : (
    <p className="t2">Replies to this kind of message are written in the full inbox. <Link className="lnk" href={`/spaces/${slug}/crm/conversations?id=${encodeURIComponent(thread.id)}`}>Open it there</Link></p>
  )

  const toast = sent && (
    <div className="toast em-mtoast" role="status"><Icon name="check" /><span>Reply on its way to {first}</span></div>
  )

  return (
    <>
      <main className="main em-donly">
        <header className="head">
          <div className="f em-g12">
            <Link className="ib" href={back} aria-label="Back to Messages"><Icon name="back" /></Link>
            <span className="av">{initials(thread.name)}</span>
            <div className="v em-g4"><h1 className="h1 em-mh1">{thread.name}</h1><p>{thread.sub}</p></div>
          </div>
        </header>
        <section className="card v em-mthread">{talk}</section>
        {composer && <div className="card em-mdbot">{composer}</div>}
        {toast}
      </main>
      <main className="ph em-ph em-ponly">
        <header className="bar">
          <Link className="ib t" href={back} aria-label="Back"><Icon name="back" /></Link>
          <span className="av em-mbav">{initials(thread.name)}</span>
          <div className="g"><h1 className="t1 cut em-pedt">{thread.name}</h1><span className="t2 cut em-blk2" role="status">{thread.sub}</span></div>
        </header>
        <div className="body em-mpbody">{talk}</div>
        {composer && <div className="bot em-mbot">{composer}</div>}
        {toast}
      </main>
    </>
  )
}
