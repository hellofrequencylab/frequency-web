'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { duplicateSpaceCampaign } from '@/lib/spaces/campaigns-actions'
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

type PeopleTab = 'clicked' | 'quiet' | 'bounced'
const TAB_WORD: Record<PeopleTab, string> = { clicked: 'Clicked', quiet: 'Did not click', bounced: 'Bounced' }

function People({ view }: { view: EmailResultView }) {
  const [tab, setTab] = useState<PeopleTab>('clicked')
  const list: ResultPerson[] = view.people[tab]
  return (
    <section className="card open em-rpeople" aria-label="Who it reached">
      <div className="f w em-g12 em-rpills" role="group" aria-label="Show">
        {(Object.keys(TAB_WORD) as PeopleTab[]).map((t) => (
          <button key={t} type="button" className={tab === t ? 'pill on' : 'pill'} aria-pressed={tab === t} onClick={() => setTab(t)}>{TAB_WORD[t]}</button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="t2 em-rnone">{tab === 'clicked' ? 'Nobody has clicked yet.' : tab === 'bounced' ? 'Nothing bounced.' : 'Everyone it reached clicked.'}</p>
      ) : (
        <ul className="rows em-rlist">
          {list.map((p) => (
            <li key={p.email} className="f">
              <span className="av" aria-hidden="true">{personInitials(p.name, p.email)}</span>
              <span className="g em-min0"><span className="t1 em-blk2 cut">{p.name ?? p.email}</span><span className="t2 cut em-blk2">{p.what}</span></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Links({ view }: { view: EmailResultView }) {
  return (
    <section className="card open em-rlinks">
      <div className="f sb em-rch"><h2 className="h2">Where people clicked</h2></div>
      {view.links.length === 0 ? (
        <div className="v em-err em-rnoclick">
          <span className="ic"><Icon name="clock" /></span>
          <h3 className="h2">{view.sending ? 'It is going out now' : 'No clicks yet'}</h3>
          <p>Most clicks come in the first day. Replies show up in Messages as they arrive.</p>
        </div>
      ) : (
        <ul className="rows em-rlist">
          {view.links.map((l) => (
            <li key={l.label} className="f sb">
              <span className="t1 em-min0 cut">{l.label}</span>
              <span className="em-rbadge">{fmt(l.count)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function EmailResultScreen({ spaceId, slug, view, readOnly }: { spaceId: string; slug: string; view: EmailResultView; readOnly: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const duplicate = () => start(async () => {
    const res = await duplicateSpaceCampaign(spaceId, slug, view.id)
    if ('error' in res) return setError(res.error)
    router.push(emailWriteHref(slug, { edit: res.data.id }))
  })
  const brought = (
    <dl className="em-rbig">
      <div className="v"><dd className="num">{fmt(view.brought.rsvps)}</dd><dt>Said yes to an event</dt></div>
      <div className="v"><dd className="num">{fmt(view.brought.joins)}</dd><dt>Joined a Circle</dt></div>
      <div className="v"><dd className="num">{fmt(view.brought.bought)}</dd><dt>Bought or booked</dt></div>
    </dl>
  )
  const small = [
    { k: 'Clicked', v: view.clicked as number | null },
    { k: 'Replied', v: view.replied },
    { k: 'Sent to', v: view.reached },
    { k: 'Delivered', v: view.delivered },
    { k: 'Bounced', v: view.bounced },
  ].filter((x) => x.v !== null)
  return (
    <>
      <main className="main em-donly" aria-busy={pending}>
        <header className="head">
          <div className="v em-g12">
            <Link className="t2 lnk em-self" href={emailTabHref(slug, 'results')}>All results</Link>
            <h1 className="h1">{view.subject}</h1>
            <p>{view.sentLine}</p>
          </div>
          {!readOnly && <div className="f"><button className="btn" type="button" onClick={duplicate} disabled={pending}><Icon name="copy" />Duplicate</button></div>}
        </header>
        {error && <p role="alert" className="t2 em-rerr">{error}</p>}
        <section className="card em-rbrought" aria-label="What it brought">
          <h2 className="h2">What it brought</h2>
          {brought}
          <dl className="em-rsmall">
            {small.map((x) => <div key={x.k} className="v"><dt className="t2">{x.k}</dt><dd className="t1">{fmt(x.v)}</dd></div>)}
          </dl>
        </section>
        <div className="cols em-rcols">
          <Links view={view} />
          <div className="v em-g40">
            <People view={view} />
            <p className="t2">{OPENS_NOTE}</p>
          </div>
        </div>
      </main>
      <main className="ph em-ph em-ponly">
        <header className="bar">
          <Link className="ib t" href={emailTabHref(slug, 'results')} aria-label="Back"><Icon name="back" /></Link>
          <div className="g"><h1 className="t1 cut em-pedt">{view.subject}</h1><span className="t2 cut em-blk2" role="status">{view.sentLine}</span></div>
        </header>
        <div className="body em-rpbody">
          <section className="card v em-rpbrought"><h2 className="h2">What it brought</h2>{brought}</section>
          <section className="card"><dl className="rows em-rpsmall">{small.map((x) => <div key={x.k} className="f sb"><dt>{x.k}</dt><dd className="t1">{fmt(x.v)}</dd></div>)}</dl></section>
          <Links view={view} />
          <People view={view} />
          <p className="t2">{OPENS_NOTE}</p>
        </div>
        {!readOnly && <div className="bot"><button className="btn full" type="button" onClick={duplicate} disabled={pending}><Icon name="copy" />Duplicate this email</button></div>}
      </main>
    </>
  )
}
