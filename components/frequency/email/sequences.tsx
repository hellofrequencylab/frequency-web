'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createTriggeredSequence } from '@/lib/spaces/automation-actions'
import { START_CHOICES, SEQUENCE_STATUS_WORD, type SequenceStatus } from '@/lib/spaces/email-sequences-core'
import type { SequenceRow } from '@/lib/spaces/email-sequences'
import { Icon } from './icons'
import { KitInput } from './kit-field'

// SEQUENCES (EMAIL-194, canvas D6 "All sequences" / "New and empty", P7). Every sequence in one table: what starts it,
// whether it is on, how many people are in it, and what it brought. A new sequence starts from the moment that
// should start it, and is a draft that sends nothing until it has an email and is turned on.

const PILL: Record<SequenceStatus, string> = { on: 'st on', paused: 'st plan', draft: 'st' }

export function sequenceHref(slug: string, id: string): string {
  return `/spaces/${slug}/email/sequences/${encodeURIComponent(id)}`
}

export function SequencesScreen({ slug, rows, readOnly }: { slug: string; rows: SequenceRow[]; readOnly: boolean }) {
  const newHref = `/spaces/${slug}/email/sequences/new`
  const empty = (
    <section className="card em-empty">
      <div className="v em-err">
        <span className="ic"><Icon name="sequence" /></span>
        <h2 className="h2">No sequences yet</h2>
        <p>A sequence is a few emails that send themselves when something happens, like someone joining or saving a seat.</p>
        {!readOnly && <div className="f w"><Link className="btn ink" href={newHref}><Icon name="plus" />New sequence</Link></div>}
      </div>
    </section>
  )
  return (
    <>
      <main className="main em-donly">
        <header className="head">
          <div className="v em-g12">
            <h1 className="h1">Sequences</h1>
            <p>Emails that send themselves when something happens.</p>
          </div>
          {!readOnly && <Link className="btn ink" href={newHref}>New sequence</Link>}
        </header>
        {rows.length === 0 ? empty : (
          <div className="card open tw">
            <table className="tbl">
              <thead>
                <tr>
                  <th scope="col" className="em-c44">Sequence</th>
                  <th scope="col" className="em-c14">Status</th>
                  <th scope="col" className="r em-c13">People in it</th>
                  <th scope="col" className="r em-c11">Clicked</th>
                  <th scope="col" className="r em-c11">Replied</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <th scope="row">
                      <Link href={sequenceHref(slug, r.id)} className="em-blk2">
                        <span className="t1 em-blk2">{r.name}</span>
                        <span className="t2">{r.starts}</span>
                      </Link>
                    </th>
                    <td><span className={PILL[r.status]}>{SEQUENCE_STATUS_WORD[r.status]}</span></td>
                    <td className="r">{r.inIt.toLocaleString('en-US')}</td>
                    <td className="r">{r.clicked.toLocaleString('en-US')}</td>
                    <td className="r">{r.replied.toLocaleString('en-US')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
      <main className="main em-ponly">
        <header className="f sb em-phead">
          <h1 className="h1">Sequences</h1>
          {!readOnly && <Link className="ib t em-new" href={newHref} aria-label="New sequence"><Icon name="plus" /></Link>}
        </header>
        <div className="em-pbody em-plist">
          {rows.length === 0 ? empty : rows.map((r) => (
            <div key={r.id} className="card f em-pcard">
              <Link href={sequenceHref(slug, r.id)} className="g v">
                <span className="t1 cut">{r.name}</span>
                <span className="f"><span className={PILL[r.status]}>{SEQUENCE_STATUS_WORD[r.status]}</span><span className="t2 cut">{r.inIt} in it, {r.clicked} clicked</span></span>
              </Link>
              <Icon name="chevright" />
            </div>
          ))}
        </div>
      </main>
    </>
  )
}

/** D6 "New and empty": pick the moment, then Draft it. */
export function NewSequenceScreen({ spaceId, slug }: { spaceId: string; slug: string }) {
  const router = useRouter()
  const [pick, setPick] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const back = `/spaces/${slug}/email/sequences`
  const draft = () => {
    const choice = START_CHOICES.find((c) => c.trigger === pick)
    if (!choice) return
    setError(null)
    start(async () => {
      const res = await createTriggeredSequence(spaceId, slug, choice.trigger, choice.name)
      if ('error' in res) {
        setError(res.error)
        return
      }
      router.replace(sequenceHref(slug, res.data.sequenceId))
    })
  }
  const choices = (
    <fieldset className="v em-sqnew">
      <legend className="h2">What should start it?</legend>
      <p className="t2">Pick the moment. The emails come after.</p>
      <div className="em-sqgrid">
        {START_CHOICES.map((c) => (
          <label key={c.trigger} className={pick === c.trigger ? 'radio on em-sqc' : 'radio em-sqc'}>
            <KitInput type="radio" name="em-sq-start" checked={pick === c.trigger} onChange={() => setPick(c.trigger)} />
            <span className="g"><span className="t1 em-blk2">{c.title}</span><span className="t2">{c.about}</span></span>
          </label>
        ))}
      </div>
      {error && <p role="alert" className="t2 em-rerr">{error}</p>}
      <div className="f"><button className="btn ink lg" type="button" disabled={!pick || pending} onClick={draft}>{pending ? 'Starting it' : 'Draft it'}</button></div>
    </fieldset>
  )
  return (
    <>
      <main className="g em-ed em-donly">
        <header className="edh">
          <Link className="ib" href={back} aria-label="Back to sequences"><Icon name="back" /></Link>
          <div className="g"><h1 className="t1 em-sqt">New sequence</h1><span className="t2">Draft. Nothing sends until you turn it on</span></div>
          <span className="st">Draft</span>
        </header>
        <div className="stage em-sqstage">{choices}</div>
      </main>
      <main className="ph em-ph em-ponly">
        <header className="bar">
          <Link className="ib t" href={back} aria-label="Back"><Icon name="back" /></Link>
          <div className="g"><h1 className="t1 cut em-pedt">New sequence</h1></div>
        </header>
        <div className="body">{choices}</div>
      </main>
    </>
  )
}
