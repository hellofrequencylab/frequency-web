'use client'

import { useId, useRef, useState } from 'react'
import { campaignRecipients, type Recipient, type RecipientFilter, type RecipientReport } from '@/lib/spaces/campaign-recipients'
import { KitInput } from './kit-field'

const filters: [RecipientFilter, string][] = [
  ['all', 'All'], ['delivered', 'Delivered'], ['opened', 'Opened'], ['clicked', 'Clicked'], ['issues', 'Delivery issues'],
]
const delivery: Record<Recipient['status'], string> = {
  delivered: 'Delivered', queued: 'Queued', sent: 'Sent, awaiting confirmation',
  bounced: 'Bounced', complained: 'Spam complaint', suppressed: 'Suppressed',
  failed: 'Failed', unknown: 'Delivery unconfirmed',
}

export function RecipientReportPanel({ slug, spaceId, campaignId }: { slug: string; spaceId: string; campaignId: string }) {
  const panel = useId()
  const request = useRef(0)
  const [expanded, setExpanded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<RecipientReport | null>(null)
  const [filter, setFilter] = useState<RecipientFilter>('all')
  const [query, setQuery] = useState('')
  const [text, setText] = useState('')

  async function load(next: RecipientFilter, search: string, page = 1) {
    const ticket = ++request.current
    setBusy(true)
    setExpanded(true)
    setReport(null)
    setFilter(next)
    setQuery(search)
    const data = await campaignRecipients(slug, spaceId, campaignId, next, search, page).catch(() => null)
    if (ticket !== request.current) return
    setReport(data)
    setBusy(false)
  }

  function close() {
    request.current++
    setExpanded(false)
    setBusy(false)
    setReport(null)
    setQuery('')
    setText('')
  }

  return (
    <section className="v em-g12" aria-label="Recipient report">
      <div>
        <button type="button" className="btn" aria-expanded={expanded} aria-controls={panel} onClick={() => expanded ? close() : void load('all', '')}>
          {expanded ? 'Hide recipients' : 'View recipients'}
        </button>
      </div>
      <div id={panel} hidden={!expanded} aria-busy={busy}>
        {expanded && (
          <div className="v em-g12">
            <h2 className="h2">Recipient activity</h2>
            <p className="t2">Delivered means the receiving server accepted the email. Opens and clicks only appear when recorded. Privacy tools can block them or trigger them automatically.</p>
            <form className="v em-g8" onSubmit={e => { e.preventDefault(); void load(filter, text.trim()) }}>
              <KitInput type="search" className="in" aria-label="Search recipient email" value={text} maxLength={254}
                autoComplete="off" placeholder="Search by email" onChange={e => setText(e.target.value)} />
              <div className="f w em-g8">
                <button className="btn sm" type="submit" disabled={busy}>Search</button>
                {(text || query || filter !== 'all') && (
                  <button className="btn txt sm" type="button" onClick={() => { setText(''); void load('all', '') }}>Reset</button>
                )}
                <button className="btn txt sm" type="button" disabled={busy} onClick={() => void load(filter, query, report?.page)}>Refresh</button>
              </div>
            </form>
            <div className="f w em-g8" role="group" aria-label="Filter recipients">
              {filters.map(([key, label]) => (
                <button key={key} className={filter === key ? 'btn ink sm' : 'btn sm'} type="button" aria-pressed={key === filter}
                  onClick={() => void load(key, text.trim())}>
                  {label}{report ? ' (' + report.counts[key].toLocaleString('en-US') + ')' : ''}
                </button>
              ))}
            </div>
            {busy ? <p role="status">Loading recipients…</p> : !report ? (
              <p role="alert">Could not load this report. Check your access and refresh.</p>
            ) : !report.rows.length ? (
              <p role="status">{query || filter !== 'all' ? 'No matching recipients. Try another filter.' : 'No recipient records yet. Refresh after delivery.'}</p>
            ) : (
              <>
                <div className="f w sb em-g8">
                  <p role="status" className="t2">Page {report.page} of {report.pages}</p>
                  {report.pages > 1 && (
                    <div className="f em-g8">
                      <button className="btn sm" type="button" disabled={report.page <= 1} onClick={() => void load(filter, query, report.page - 1)}>Previous</button>
                      <button className="btn sm" type="button" disabled={report.page >= report.pages} onClick={() => void load(filter, query, report.page + 1)}>Next</button>
                    </div>
                  )}
                </div>
                <ul className="card rows" aria-label="Recipients">
                  {report.rows.map(r => (
                    <li key={r.email} className="row">
                      <div className="v em-g8 em-min0">
                        <span className="t1 [overflow-wrap:anywhere]">{r.email}</span>
                        <span className="t2">{delivery[r.status]} · {r.opened ? 'Open recorded' : 'No open recorded'} · {r.clicked ? 'Click recorded' : 'No click recorded'}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
