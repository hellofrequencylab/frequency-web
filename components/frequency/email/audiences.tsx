'use client'

import Link from 'next/link'
import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { previewSpaceAudience } from '@/lib/spaces/campaigns-actions'
import { createSpaceSegment, deleteSpaceSegment, updateSpaceSegment } from '@/lib/spaces/segments-actions'
import { ALWAYS_LEFT_OUT, AUDIENCE_KIND_LABEL, audienceAppHref, bigAudienceNote, duplicateRulesFor, personInitials, smallerAudiences } from '@/lib/spaces/email-audiences-core'
import { kindsLeft, optionsFor, ruleSentence, rulesToFilter, RULE_KIND_LABEL, type AudienceRuleChoices, type AudienceRuleKind, type AudienceRuleRow } from '@/lib/spaces/email-audience-rules'
import { emailWriteHref } from '@/lib/spaces/email-app-core'
import type { EmailAudiencesView } from '@/lib/spaces/email-audiences'
import { Icon } from './icons'
import { KitInput } from './kit-field'

// AUDIENCES (EMAIL-195, canvas D7 / P10). Every list this Space can email on the left, the picked one on the right:
// how many people get it today (the send's own count, so the left-out people are already gone), its rules as
// chips you can change, a few of its people, and "Email these people". On a phone the lists are one page and a
// list opens on its own page. A saved audience is a Space segment, so the writer and both send paths see it.

type Picked = NonNullable<EmailAudiencesView['picked']>
type Count = { state: 'idle' } | { state: 'counting' } | { state: 'done'; eligible: number } | { state: 'failed' }

const fmt = (n: number) => n.toLocaleString('en-US')

function countOf(p: Picked): number | null {
  return p.summary.state === 'available' || p.summary.state === 'capped' ? p.summary.eligible : null
}

function LeftOut() {
  return (
    <div className="note">
      <Icon name="shield" />
      <span className="g"><b>Always left out:</b> {ALWAYS_LEFT_OUT}</span>
    </div>
  )
}

function CountLine({ count, idle }: { count: Count; idle?: string }) {
  if (count.state === 'counting') {
    return <span className="f think em-g14" role="status"><span className="sk em-ausk" /><span className="t2">Counting</span></span>
  }
  if (count.state === 'done') {
    return (
      <span className="f em-g14 em-base" role="status">
        <span className="num">{fmt(count.eligible)}</span>
        <span className="t2">{count.eligible === 0 ? 'people match' : count.eligible === 1 ? 'person gets it today' : 'people get it today'}</span>
      </span>
    )
  }
  return <span className="t2" role="status">{count.state === 'failed' ? 'We could not count this just now' : idle ?? 'Add a rule to see who gets it'}</span>
}

/** One rule's chip: tap it to pick another value from a short list. */
function RuleChip({ label, options, value, onPick, focus }: { label: string; options: { value: string; label: string }[]; value: string; onPick: (v: string) => void; focus?: boolean }) {
  const [open, setOpen] = useState(false)
  const shown = options.find((o) => o.value === value)?.label ?? label
  return (
    <span className="em-auchip">
      <button type="button" className={focus ? 'chip is-focus em-chip' : 'chip em-chip'} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {shown}
        <Icon name="chevdown" />
      </button>
      {open && (
        <div className="menu em-aumenu" role="listbox" aria-label={label}>
          {options.map((o) => (
            <button key={o.value} type="button" role="option" aria-selected={o.value === value} className={o.value === value ? 'on' : undefined} onClick={() => { setOpen(false); onPick(o.value) }}>
              {o.label}
            </button>
          ))}
        </div>
      )}
    </span>
  )
}

/** The rule rows, live count, Cancel / Save. Used for a new audience, a duplicate, and a saved one's rules. */
function RulesEditor({ spaceId, slug, choices, saved, startRows, startName, count: savedCount, phone, actions }: {
  spaceId: string
  slug: string
  choices: AudienceRuleChoices
  saved: { id: string; key: string } | null
  startRows: AudienceRuleRow[]
  startName: string
  count: number | null
  phone?: boolean
  /** What sits beside the count while nothing has changed (Duplicate, Email these people). */
  actions?: React.ReactNode
}) {
  const router = useRouter()
  const [name, setName] = useState(startName)
  const [rows, setRows] = useState<AudienceRuleRow[]>(startRows)
  const [adding, setAdding] = useState(false)
  const [count, setCount] = useState<Count>(savedCount === null ? { state: 'idle' } : { state: 'done', eligible: savedCount })
  const [error, setError] = useState<string | null>(null)
  const [saving, startSaving] = useTransition()
  const filter = rulesToFilter(rows)
  const filterKey = filter ? JSON.stringify(filter) : ''
  const [baseKey, setBaseKey] = useState(() => {
    const f = rulesToFilter(startRows)
    return f ? JSON.stringify(f) : ''
  })
  const dirty = !saved || filterKey !== baseKey

  useEffect(() => {
    if (!dirty) return
    if (!filterKey) {
      const t = setTimeout(() => setCount({ state: 'idle' }), 0)
      return () => clearTimeout(t)
    }
    let live = true
    const t = setTimeout(() => {
      setCount({ state: 'counting' })
      previewSpaceAudience(spaceId, JSON.parse(filterKey), 'marketing')
        .then((s) => live && setCount(s.state === 'available' || s.state === 'capped' ? { state: 'done', eligible: s.eligible } : { state: 'failed' }))
        .catch(() => live && setCount({ state: 'failed' }))
    }, 400)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [dirty, filterKey, spaceId])

  const left = kindsLeft(rows, choices)
  const kindOptions = left.map((k) => ({ value: k, label: RULE_KIND_LABEL[k] }))

  function cancel() {
    setRows(startRows)
    setAdding(false)
    setError(null)
    if (!saved) router.push(audienceAppHref(slug))
    else setCount(savedCount === null ? { state: 'idle' } : { state: 'done', eligible: savedCount })
  }

  function save() {
    setError(null)
    if (!saved && !name.trim()) return setError('Give this audience a name.')
    if (!filter) return setError('Add at least one rule.')
    startSaving(async () => {
      if (saved) {
        const res = await updateSpaceSegment(spaceId, slug, saved.id, startName, filter)
        if ('error' in res) return setError(res.error)
        setBaseKey(filterKey)
        router.refresh()
      } else {
        const res = await createSpaceSegment(spaceId, slug, name, filter)
        if ('error' in res) return setError(res.error)
        router.push(audienceAppHref(slug, `seg:${res.data.id}`))
      }
    })
  }

  return (
    <>
      {saved ? (
        !phone && <h2 className="h2">{startName}</h2>
      ) : (
        <label className="em-auname">
          <span className="sr-only">Audience name</span>
          <KitInput className="h2" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name this audience" maxLength={80} />
        </label>
      )}
      <div className="f sb w em-g12">
        <CountLine count={count} />
        {dirty ? (
          <div className="f em-g8">
            <button className="btn sm" type="button" onClick={cancel}>Cancel</button>
            <button className="btn sm ink" type="button" onClick={save} disabled={saving} aria-busy={saving}>{saving ? 'Saving' : 'Save'}</button>
          </div>
        ) : actions}
      </div>
      <ul className="rows em-aurules" aria-label="Rules">
        {rows.map((r, i) => (
          <li key={`${r.kind}-${i}`} className="f w em-aurule">
            <span className="em-aulead">{ruleSentence(r.kind, i)}</span>
            <RuleChip label={RULE_KIND_LABEL[r.kind]} options={optionsFor(r.kind, choices)} value={r.value} onPick={(v) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, value: v } : x)))} />
            <span className="g" />
            <button className="ib" type="button" aria-label="Remove this rule" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}><Icon name="close" /></button>
          </li>
        ))}
        {adding && kindOptions.length > 0 && (
          <li className="f em-aurule">
            <span className="em-aulead em-strong">{rows.length === 0 ? 'People who' : 'and'}</span>
            <RuleChip focus label="pick a rule" options={kindOptions} value="" onPick={(k) => {
              const kind = k as AudienceRuleKind
              setAdding(false)
              setRows((rs) => [...rs, { kind, value: optionsFor(kind, choices)[0]?.value ?? '' }])
            }} />
          </li>
        )}
      </ul>
      {left.length > 0 && !adding && (
        <div><button className="btn sm" type="button" onClick={() => setAdding(true)}><Icon name="plus" />Add a rule</button></div>
      )}
      {left.length === 0 && rows.length === 0 && (
        <p className="t2">Once this Space has events, Circles, memberships or tags, you can build an audience from them.</p>
      )}
      {error && <p role="alert" className="t2 em-rerr">{error}</p>}
      {count.state === 'done' && count.eligible === 0 && rows.length > 1 && (
        <div className="note wait">
          <Icon name="alert" />
          <span className="g"><b>These rules leave nobody.</b> Each rule narrows the list, so try removing one.</span>
        </div>
      )}
    </>
  )
}

function People({ p }: { p: Picked }) {
  if (p.people.length === 0) return null
  return (
    <div className="v em-g8">
      <h3 className="lab">Some of the people in it</h3>
      <ul className="em-aupeople">
        {p.people.map((m) => (
          <li key={m.contactId} className="f">
            <span className="av" aria-hidden="true">{personInitials(m.name, m.email)}</span>
            <span className="em-min0">
              <span className="t1 em-blk2 cut">{m.name ?? m.email}</span>
              {m.name && <span className="t2 cut em-blk2">{m.email}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function DeleteSaved({ spaceId, slug, id }: { spaceId: string; slug: string; id: string }) {
  const router = useRouter()
  const [sure, setSure] = useState(false)
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  if (!sure) return <button className="ib" type="button" aria-label="Delete this audience" onClick={() => setSure(true)}><Icon name="trash" /></button>
  return (
    <span className="f em-g8">
      <button className="btn sm" type="button" onClick={() => setSure(false)}>Keep it</button>
      <button className="btn sm dng" type="button" disabled={pending} onClick={() => start(async () => {
        const res = await deleteSpaceSegment(spaceId, slug, id)
        if ('error' in res) return setError(res.error)
        router.push(audienceAppHref(slug))
      })}>Delete it</button>
      {error && <span role="alert" className="t2 em-rerr">{error}</span>}
    </span>
  )
}

/** The picked list (D7 right side, P10a body). */
function Detail({ spaceId, slug, view, readOnly, phone }: { spaceId: string; slug: string; view: EmailAudiencesView; readOnly: boolean; phone?: boolean }) {
  const p = view.picked
  if (!p) return null
  const n = countOf(p)
  const dup = p.edit ? p.edit.rows : duplicateRulesFor(p.key)
  const editable = !readOnly && p.edit !== null && p.edit.rows.length > 0 && p.edit.rows.length === p.rules.length
  // EMAIL-223 (D7d / P10d): a list bigger than a day of sending says so, and offers smaller ones.
  const big = bigAudienceNote(p.key, n, view.dailyLimit, phone)
  const others = big && n !== null ? smallerAudiences(view.entries, p.key, n) : []
  const emailBtn = readOnly ? null : n === 0 || n === null
    ? <button className="btn sm" type="button" disabled><Icon name="mail" />Email these people</button>
    : <Link className="btn sm ink" href={emailWriteHref(slug, { to: p.key })}><Icon name="mail" />Email these people</Link>
  const actions = (
    <div className="f em-g8">
      {!readOnly && p.edit && <DeleteSaved spaceId={spaceId} slug={slug} id={p.edit.id} />}
      {!readOnly && dup && <Link className="ib" href={`${audienceAppHref(slug)}?new=1&from=${encodeURIComponent(p.key)}`} aria-label="Duplicate"><Icon name="copy" /></Link>}
      {!phone && emailBtn}
    </div>
  )
  return (
    <>
      {editable && p.edit ? (
        <RulesEditor key={p.key} spaceId={spaceId} slug={slug} choices={view.choices} saved={{ id: p.edit.id, key: p.key }} startRows={p.edit.rows} startName={p.label} count={n} phone={phone} actions={actions} />
      ) : (
        <>
          {!phone && <h2 className="h2">{p.label}</h2>}
          <div className="f sb w em-g12">
            <CountLine count={n === null ? { state: 'failed' } : { state: 'done', eligible: n }} />
            {actions}
          </div>
          {p.rules.length > 0 ? (
            <ul className="rows em-aurules" aria-label="Rules">
              {p.rules.map((r) => (
                <li key={r.lead + r.value} className="f w em-aurule">
                  <span className="em-aulead">{r.lead}</span>
                  <span className="chip em-chip">{r.value}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p>{p.about}</p>
          )}
        </>
      )}
      {big && (
        <>
          <div className="note wait" role="note">
            <Icon name="alert" />
            <span className="g"><b>{big.lead}</b> {big.rest}</span>
          </div>
          {others.length > 0 && (
            <div className="v em-g12">
              <h3 className="lab">Try one of these instead</h3>
              {phone ? (
                <section className="card"><div className="rows">{others.map((o) => <Link key={o.key} className="row em-aualt" href={audienceAppHref(slug, o.key)}><span className="t1 g">{o.label}</span><span className="t1">{fmt(o.eligible ?? 0)}</span></Link>)}</div></section>
              ) : (
                <div className="f w em-g12">{others.map((o) => <Link key={o.key} className="pill" href={audienceAppHref(slug, o.key)}>{o.label} <b>{fmt(o.eligible ?? 0)}</b></Link>)}</div>
              )}
            </div>
          )}
        </>
      )}
      {!big && p.summary.state === 'capped' && (
        <div className="note wait">
          <Icon name="alert" />
          <span className="g"><b>This is a very big list.</b> One send reads the first {fmt(p.summary.cappedAt ?? 0)} contacts. A smaller group usually gets more replies.</span>
        </div>
      )}
      <LeftOut />
      <People p={p} />
      {phone && emailBtn && <div className="bot em-aubot">{n ? <Link className="btn ink lg full" href={emailWriteHref(slug, { to: p.key })}><Icon name="mail" />Email these people</Link> : <button className="btn lg full" type="button" disabled>Email these people</button>}</div>}
    </>
  )
}

/** "Save your own groups" (D7 "No saved audiences yet", P10e). */
function SaveYourOwn({ slug, choices, readOnly, card }: { slug: string; choices: AudienceRuleChoices; readOnly: boolean; card?: boolean }) {
  const first = kindsLeft([], choices)[0]
  const start = first ? optionsFor(first, choices)[0] : null
  const body = (
    <>
      <h2 className="h2">Save your own groups</h2>
      <p>The built-in lists are always here. When you find yourself picking the same people twice, save them as an audience.</p>
      {!readOnly && (
        <div className="f w">
          <Link className="btn ink" href={`${audienceAppHref(slug)}?new=1${start && first ? `&from=${encodeURIComponent(first === 'tag' ? `tag:${start.value}` : start.value)}` : ''}`}>
            {start ? 'Start with this' : 'Make one'}
          </Link>
        </div>
      )}
    </>
  )
  if (card) return <section className="card"><div className="v em-err">{body}</div></section>
  return body
}

export function AudiencesScreen({ spaceId, slug, view, readOnly, hasAud, creating }: {
  spaceId: string
  slug: string
  view: EmailAudiencesView
  readOnly: boolean
  /** A list was asked for by address (the phone shows it on its own page). */
  hasAud: boolean
  /** ?new=1: the rows a new audience opens with (a duplicate brings its list's rules). */
  creating: AudienceRuleRow[] | null
}) {
  const noSaved = !view.entries.some((e) => e.kind === 'saved')
  const newHref = `${audienceAppHref(slug)}?new=1`
  const showEmpty = noSaved && !hasAud && !creating
  const editor = (phone: boolean) => creating && (
    <RulesEditor spaceId={spaceId} slug={slug} choices={view.choices} saved={null} startRows={creating} startName="" count={null} phone={phone} />
  )
  return (
    <>
      <main className="main em-donly">
        <header className="head">
          <div className="v em-g12"><h1 className="h1">Audiences</h1></div>
          {!readOnly && <Link className="btn ink" href={newHref}><Icon name="plus" />New audience</Link>}
        </header>
        <div className="cols em-aucols">
          <nav aria-label="Audiences" className="em-aunav">
            {view.entries.map((e) => {
              const on = !creating && !showEmpty && view.picked?.key === e.key
              return (
                <Link key={e.key} href={audienceAppHref(slug, e.key)} className="f em-auitem" aria-current={on ? 'true' : undefined}>
                  <span className="g"><span className="t1 em-blk2">{e.label}</span><span className="t2">{AUDIENCE_KIND_LABEL[e.kind]}</span></span>
                  <span className="t2 em-aun">{e.eligible === null ? '' : fmt(e.eligible)}</span>
                </Link>
              )
            })}
          </nav>
          <section className="card pad v em-g28" aria-live="polite">
            {creating ? editor(false) : showEmpty ? <SaveYourOwn slug={slug} choices={view.choices} readOnly={readOnly} /> : <Detail spaceId={spaceId} slug={slug} view={view} readOnly={readOnly} />}
          </section>
        </div>
      </main>

      {hasAud || creating ? (
        <main className="ph em-ph em-ponly em-auph">
          <header className="bar">
            <Link className="ib t" href={audienceAppHref(slug)} aria-label="Back"><Icon name="back" /></Link>
            <div className="g"><h1 className="t1 cut em-pedt">{creating ? 'New audience' : view.picked?.label ?? 'Audience'}</h1></div>
          </header>
          <div className="body em-aupbody">
            {creating ? editor(true) : <Detail spaceId={spaceId} slug={slug} view={view} readOnly={readOnly} phone />}
            {creating && <LeftOut />}
          </div>
        </main>
      ) : (
        <main className="main em-ponly">
          <header className="f sb em-phead">
            <h1 className="h1">Audiences</h1>
            {!readOnly && <Link className="ib t em-new" href={newHref} aria-label="New audience"><Icon name="plus" /></Link>}
          </header>
          <div className="em-pbody">
            <section className="card">
              <div className="rows">
                {view.entries.map((e) => (
                  <Link key={e.key} className="row" href={audienceAppHref(slug, e.key)}>
                    <span className="g"><span className="t1">{e.label}</span><span className="t2">{AUDIENCE_KIND_LABEL[e.kind]}</span></span>
                    <span className="t1 em-tnum">{e.eligible === null ? '' : fmt(e.eligible)}</span>
                    <Icon name="chevright" />
                  </Link>
                ))}
              </div>
            </section>
            {noSaved && <SaveYourOwn slug={slug} choices={view.choices} readOnly={readOnly} card />}
          </div>
        </main>
      )}
    </>
  )
}
