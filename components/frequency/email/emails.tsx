'use client'

import Link from 'next/link'
import { useEffect, useId, useRef, useState, useTransition, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { askConfirm } from '@/lib/ui/ask'
import { isError, type ActionResult } from '@/lib/action-result'
import { EMAIL_LIST_TABS, EMAIL_ROW_ACTION_LABEL, emailRowActions, filterEmailRows, type EmailListRow, type EmailListTab, type EmailRowAction } from '@/lib/spaces/email-list-core'
import { cancelScheduledSpaceCampaign, deleteSpaceDraftCampaign, duplicateSpaceCampaign } from '@/lib/spaces/campaigns-actions'
import { draftEmailFromAsk } from '@/lib/spaces/email-ask-actions'
import { emailResultHref, emailTabHref, emailWriteHref, rowNumbers, rowStatusPill } from '@/lib/spaces/email-app-core'
import { Icon, type EmailIconName } from './icons'
import { EmailVeraAsk } from './vera-ask'
import { KitInput } from './kit-field'
import { useDialogFocusTrap } from '@/components/ui/use-dialog-focus-trap'

// EMAILS (EMAIL-190, canvas D2 + states, P2 + states). Every email in one list: All, Drafts, Scheduled, Sent,
// In a sequence, and a search over the subject and the audience. Desktop is the canvas table, the phone its row
// cards; the row menu is a menu on desktop and a sheet on a phone. Every choice runs a guarded server action
// (editor gate, Space pin, status in the write), so the list adds no new way to send.

export interface EmailsRow extends EmailListRow {
  /** The When column, worded on the server in the Space's time zone. */
  when: string
}

const ACTION_ICON: Record<EmailRowAction, EmailIconName> = { results: 'chart', duplicate: 'copy', drafts: 'pencil', delete: 'trash' }

function useRowActions(spaceId: string, slug: string) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const run = <T,>(fn: () => Promise<ActionResult<T>>, after?: (data: T) => void) => {
    setError(null)
    start(async () => {
      const res = await fn()
      if (isError(res)) {
        setError(res.error)
        return
      }
      if (after) after(res.data)
      else router.refresh()
    })
  }
  const act = async (a: EmailRowAction, row: EmailsRow) => {
    const id = row.campaignId
    if (!id) return
    if (a === 'results') return router.push(row.status === 'sent' || row.status === 'sending' ? emailResultHref(slug, id) : emailTabHref(slug, 'results'))
    if (a === 'duplicate') return run(() => duplicateSpaceCampaign(spaceId, slug, id), ({ id: copy }) => router.push(emailWriteHref(slug, { edit: copy })))
    if (a === 'drafts') {
      const yes = await askConfirm(`Move "${row.subject}" back to drafts? It will not send until you send or schedule it again.`, { yes: 'Move to drafts', no: 'Keep it scheduled' })
      if (yes) run(() => cancelScheduledSpaceCampaign(spaceId, slug, id))
      return
    }
    const yes = await askConfirm(`Delete the draft "${row.subject}"? This cannot be undone.`, { yes: 'Delete draft', no: 'Keep it', danger: true })
    if (yes) run(() => deleteSpaceDraftCampaign(spaceId, slug, id))
  }
  return { act, error, pending }
}

/** Desktop row menu (D2 "The row menu, open"). */
function RowMenu({ row, readOnly, onAct }: { row: EmailsRow; readOnly: boolean; onAct: (a: EmailRowAction) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const actions = readOnly ? emailRowActions(row).filter((a) => a === 'results') : emailRowActions(row)
  if (actions.length === 0) return null
  return (
    <div ref={ref} className="em-mwrap">
      <button className={open ? 'ib on' : 'ib'} type="button" aria-label={`More for ${row.subject}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="more" />
      </button>
      {open && (
        <div className="menu em-rmenu" role="menu" aria-label={row.subject}>
          {actions.map((a) => (
            <button key={a} type="button" role="menuitem" className={a === 'delete' ? 'dng' : undefined} onClick={() => { setOpen(false); onAct(a) }}>
              <Icon name={ACTION_ICON[a]} />
              {EMAIL_ROW_ACTION_LABEL[a]}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** EMAIL-223 (P2f "Swipe a row"): on a phone, swipe a row left to show Duplicate and Delete (or Move to drafts)
 *  behind it. A touch shortcut only: the ··· sheet still offers every action, so the buttons behind stay out of the
 *  tab order and the screen reader until the row is open. */
function SwipeRow({ actions, onAct, children }: { actions: EmailRowAction[]; onAct: (a: EmailRowAction) => void; children: ReactNode }) {
  const width = actions.length * 84
  const [dx, setDx] = useState(0)
  const [open, setOpen] = useState(false)
  const start = useRef<{ x: number; y: number; base: number; moved: boolean } | null>(null)
  if (actions.length === 0) return <>{children}</>
  const down = (e: RPointerEvent) => { if (e.pointerType !== 'mouse') start.current = { x: e.clientX, y: e.clientY, base: open ? -width : 0, moved: false } }
  const move = (e: RPointerEvent) => {
    const s = start.current
    if (!s) return
    const ddx = e.clientX - s.x
    if (!s.moved && Math.abs(ddx) < 8) return
    if (!s.moved && Math.abs(e.clientY - s.y) > Math.abs(ddx)) { start.current = null; return }
    s.moved = true
    setDx(Math.max(-width, Math.min(0, s.base + ddx)))
  }
  const up = () => {
    const s = start.current
    start.current = null
    if (!s?.moved) return
    const next = dx < -width / 2
    setOpen(next)
    setDx(next ? -width : 0)
  }
  return (
    <div className={open ? 'em-swipe on' : 'em-swipe'}>
      <div className="f em-swacts" inert={!open} aria-hidden={!open}>
        {actions.map((a) => (
          <button key={a} type="button" className={a === 'delete' ? 'act em-swdel' : 'act'} onClick={() => { setOpen(false); setDx(0); onAct(a) }}>{EMAIL_ROW_ACTION_LABEL[a]}</button>
        ))}
      </div>
      <div
        className="em-swcard"
        style={{ transform: `translateX(${dx}px)` }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClickCapture={(e) => { if (open || dx !== 0) { e.preventDefault(); e.stopPropagation(); setOpen(false); setDx(0) } }}
      >
        {children}
      </div>
    </div>
  )
}

/** Phone row menu (P2g): a sheet titled with the email's subject. */
function RowSheet({ row, readOnly, onAct, onClose }: { row: EmailsRow; readOnly: boolean; onAct: (a: EmailRowAction) => void; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  useDialogFocusTrap(true, panel)
  useEffect(() => {
    close.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const actions = readOnly ? emailRowActions(row).filter((a) => a === 'results') : emailRowActions(row)
  return (
    <div className="em-sheet">
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <section ref={panel} className="sheet" role="dialog" aria-modal="true" aria-label={row.subject}>
        <span className="grab" aria-hidden="true" />
        <header className="f sb"><h2 className="h2">{row.subject}</h2><button ref={close} className="ib t" type="button" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
        <div className="em-sacts">
          {actions.map((a) => (
            <button key={a} type="button" className={a === 'delete' ? 'row dng' : 'row'} onClick={() => { onClose(); onAct(a) }}>
              <Icon name={ACTION_ICON[a]} />
              <span className="t1">{EMAIL_ROW_ACTION_LABEL[a]}</span>
            </button>
          ))}
        </div>
        <div className="em-gap" />
      </section>
    </div>
  )
}

function Tabs({ tab, setTab, phone }: { tab: EmailListTab; setTab: (t: EmailListTab) => void; phone?: boolean }) {
  return (
    <div className={phone ? 'f em-ptabs' : 'f w em-tabs'} role="group" aria-label="Show">
      {EMAIL_LIST_TABS.map((t) => (
        <button key={t.value} className={t.value === tab ? 'pill on' : 'pill'} type="button" aria-pressed={t.value === tab} onClick={() => setTab(t.value)}>{t.label}</button>
      ))}
    </div>
  )
}

function Empty({ phone, query, onClear, onVera, onBlank, onDraftThis, vera, busy }: {
  phone?: boolean; query: string; onClear: () => void; onVera: () => void; onBlank: string; onDraftThis: () => void; vera: boolean; busy: boolean
}) {
  const searching = query.trim().length > 0
  return (
    <section className="card">
      <div className={phone ? 'v em-err em-perr' : 'v em-err'}>
        <span className="ic"><Icon name={searching ? 'search' : 'mail'} /></span>
        <h2 className="h2">{searching ? `No emails match ${query.trim()}` : 'Nothing here yet'}</h2>
        <p>{searching ? 'Try a word from the subject, or the name of the audience.' : vera ? 'Start with a sentence and let Vera draft it, or open a blank email.' : 'Open a blank email, or start from Home.'}</p>
        <div className="f w">
          {searching ? (
            <>
              <button className="btn" type="button" onClick={onClear}>Clear search</button>
              {vera && <button className="btn pa" type="button" onClick={onDraftThis} disabled={busy}><Icon name="sparkle" />{busy ? 'Vera is writing' : 'Draft one about this'}</button>}
            </>
          ) : (
            <>
              {vera && <button className="btn pa" type="button" onClick={onVera}><Icon name="sparkle" />Ask Vera to draft</button>}
              <Link className="btn" href={onBlank}>Blank email</Link>
            </>
          )}
        </div>
      </div>
    </section>
  )
}

export function EmailsScreen({ spaceId, slug, rows, readOnly, vera }: { spaceId: string; slug: string; rows: EmailsRow[]; readOnly: boolean; vera: boolean }) {
  const router = useRouter()
  const searchId = useId()
  const [tab, setTab] = useState<EmailListTab>('all')
  const [query, setQuery] = useState('')
  const [asking, setAsking] = useState(false)
  const [phoneSearch, setPhoneSearch] = useState(false)
  const [sheet, setSheet] = useState<EmailsRow | null>(null)
  const [drafting, startDraft] = useTransition()
  const [draftError, setDraftError] = useState<string | null>(null)
  const { act, error, pending } = useRowActions(spaceId, slug)
  const shown = filterEmailRows(rows, tab, query) as EmailsRow[]
  const canVera = vera && !readOnly
  const blank = emailWriteHref(slug)

  const draftThis = () => {
    setDraftError(null)
    startDraft(async () => {
      const res = await draftEmailFromAsk(spaceId, `An email about ${query.trim()}`)
      if ('error' in res) return setDraftError(res.error)
      router.push(emailWriteHref(slug, { edit: res.data.id }))
    })
  }
  const empty = (phone?: boolean) => (
    <Empty phone={phone} query={query} onClear={() => setQuery('')} onVera={() => setAsking(true)} onBlank={blank} onDraftThis={draftThis} vera={canVera} busy={drafting} />
  )
  const note = (error || draftError) && <p className="t2 dng" role="alert">{error ?? draftError}</p>

  return (
    <>
      {/* DESKTOP (D2). */}
      <main className="main em-donly" aria-busy={pending}>
        <header className="head">
          <h1 className="h1">Emails</h1>
          {!readOnly && (
            <div className="f">
              {canVera && <button className={asking ? 'btn is-hover' : 'btn'} type="button" aria-expanded={asking} onClick={() => setAsking((v) => !v)}><Icon name="sparkle" />Ask Vera to draft</button>}
              <Link className="btn ink" href={blank}><Icon name="plus" />New email</Link>
            </div>
          )}
        </header>
        {asking && canVera && <EmailVeraAsk spaceId={spaceId} slug={slug} look="desk" placeholder="Invite last month\u2019s guests to Sunday circle" />}
        <div className="f sb w">
          <Tabs tab={tab} setTab={setTab} />
          <label className="in search em-search" htmlFor={searchId}>
            <Icon name="search" />
            <span className="g"><KitInput id={searchId} className="em-sin" type="search" placeholder="Search subject or audience" value={query} onChange={(e) => setQuery(e.target.value)} /></span>
          </label>
        </div>
        {note}
        {shown.length === 0 ? empty() : (
          <div className="card open tw">
            <table className="tbl">
              <thead>
                <tr>
                  <th scope="col" className="em-c46">Email</th>
                  <th scope="col" className="em-c17">Status</th>
                  <th scope="col" className="em-c16">When</th>
                  <th scope="col" className="r em-c9">Clicked</th>
                  <th scope="col" className="r em-c8">Replied</th>
                  <th scope="col" className="em-c4"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const pill = rowStatusPill(r.status)
                  return (
                    <tr key={r.key}>
                      <th scope="row"><Link className="em-blk" href={r.href}><span className="t1">{r.subject}</span><span className="t2">{r.detail}</span></Link></th>
                      <td><span className={pill.cls}>{pill.label}</span></td>
                      <td className="nb">{r.when}</td>
                      <td className="r">{r.clicked ?? ''}</td>
                      <td className="r">{r.replied ?? ''}</td>
                      <td><RowMenu row={r} readOnly={readOnly} onAct={(a) => act(a, r)} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* PHONE (P2). */}
      <main className="main em-ponly" aria-busy={pending}>
        {phoneSearch ? (
          <header className="f em-psearch">
            <label className="in search g" htmlFor={`${searchId}-p`}>
              <Icon name="search" />
              <KitInput id={`${searchId}-p`} className="em-sin" type="search" aria-label="Search emails" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
            </label>
            <button className="btn txt" type="button" onClick={() => { setPhoneSearch(false); setQuery('') }}>Cancel</button>
          </header>
        ) : (
          <>
            <header className="f sb em-phead">
              <h1 className="h1">Emails</h1>
              <div className="f">
                <button className="ib t" type="button" aria-label="Search" onClick={() => setPhoneSearch(true)}><Icon name="search" /></button>
                {!readOnly && <Link className="ib t em-new" href={blank} aria-label="New email"><Icon name="plus" /></Link>}
              </div>
            </header>
            <Tabs tab={tab} setTab={setTab} phone />
          </>
        )}
        <div className="em-pbody em-plist">
          {asking && canVera && <EmailVeraAsk spaceId={spaceId} slug={slug} look="phone" placeholder="Invite last month\u2019s guests to Sunday circle" />}
          {phoneSearch && query.trim() && <p className="t2" role="status">{shown.length === 1 ? '1 email matches' : `${shown.length} emails match`} &quot;{query.trim()}&quot;</p>}
          {note}
          {shown.length === 0 ? empty(true) : shown.map((r) => {
            const pill = rowStatusPill(r.status)
            const nums = r.status === 'sent' || r.status === 'on' ? rowNumbers(r.clicked, r.replied) : ''
            return (
              <SwipeRow key={r.key} actions={readOnly ? [] : emailRowActions(r).filter((a) => a !== 'results').slice(0, 2)} onAct={(a) => act(a, r)}>
                <div className="card f em-pcard">
                  <Link href={r.href} className="g v">
                    <span className="t1 cut">{r.subject}</span>
                    <span className="f"><span className={pill.cls}>{pill.label}</span><span className="t2 cut">{nums || r.when}</span></span>
                  </Link>
                  {emailRowActions(r).length > 0 && !readOnly && (
                    <button className="ib t" type="button" aria-label={`More for ${r.subject}`} aria-haspopup="dialog" onClick={() => setSheet(r)}><Icon name="more" /></button>
                  )}
                </div>
              </SwipeRow>
            )
          })}
        </div>
        {sheet && <RowSheet row={sheet} readOnly={readOnly} onAct={(a) => act(a, sheet)} onClose={() => setSheet(null)} />}
      </main>
    </>
  )
}

/** D2 / P2 "Loading". */
export function EmailsLoading() {
  const rows = [['em-w52', 'em-w34'], ['em-w61', 'em-w41'], ['em-w70', 'em-w48'], ['em-w52', 'em-w41']]
  return (
    <>
      <main className="main em-donly" aria-busy="true">
        <header className="head"><h1 className="h1">Emails</h1></header>
        <div className="card em-skcard">
          <div className="rows em-rs em-sk-rows">
            {rows.map(([a, b], i) => (
              <div key={i} className="f em-r"><span className="sk em-sq" /><span className="g v em-skv"><span className={`sk em-l1 ${a}`} /><span className={`sk em-l2 ${b}`} /></span><span className="sk em-pill" /></div>
            ))}
          </div>
        </div>
      </main>
      <main className="main em-ponly" aria-busy="true">
        <header className="f sb em-phead"><h1 className="h1">Emails</h1></header>
        <div className="em-pbody em-plist">
          {rows.map(([a, b], i) => (
            <div key={i} className="card f em-pcard em-pad"><span className="g v em-skv"><span className={`sk em-l1 ${a}`} /><span className={`sk em-l2 ${b}`} /></span></div>
          ))}
        </div>
      </main>
    </>
  )
}
