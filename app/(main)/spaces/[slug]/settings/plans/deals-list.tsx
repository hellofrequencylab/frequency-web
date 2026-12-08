'use client'

// THE DEALS TABLE (LIVE-3195, owner 2026-12-08: "Sort these deals immediately. They need to have the info
// about where they came from, emails, what they are doing... and relevant dates"). Every Deal, project or
// not, one row each: who, their email and what they do; where they came from; the pipeline stage; when it
// was added, last emailed, and the next date (the next scheduled send, a booking, or the due day). Sorted
// on the server (lib/crm/deal-facts-core.ts compareDealFacts): furthest-along stage first, On hold last,
// then the soonest next date.

import type { DealFacts } from '@/lib/crm/deal-facts-core'

export type DealsListRow = {
  /** The row's key: the project id, or the deal id for a deal with no project yet. */
  key: string
  title: string
  facts: DealFacts | null
  onOpen: () => void
  pending?: boolean
}

// The three groups, top to bottom (owner 2026-12-08: "priority deals at the top... scraped deals with no
// responses are down at the bottom"). On hold stays under both.
const TIER_LABEL: Record<number, string> = { 0: 'Priority: replied or added by hand', 1: 'Scraped, no reply yet', 2: 'On hold' }

const GRID = 'md:grid-cols-[minmax(0,2.6fr)_minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,0.8fr)_minmax(0,0.9fr)_minmax(0,1.2fr)]'

function day(iso: string | null | undefined, timeZone: string): string | null {
  if (!iso) return null
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso)
  if (Number.isNaN(d.getTime())) return null
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: iso.length === 10 ? 'UTC' : timeZone }).format(d)
}

function StageTag({ stage }: { stage: string }) {
  const hold = /hold/i.test(stage)
  const lead = /^lead$/i.test(stage)
  const tone = hold ? 'text-subtle border-border' : lead ? 'text-muted border-border' : 'text-text border-border-strong'
  return <span className={`inline-block whitespace-nowrap rounded-control border px-2 py-0.5 text-meta ${tone}`}>{stage}</span>
}

export function DealsList({ rows, timeZone, heading = 'Deals' }: { rows: DealsListRow[]; timeZone: string; heading?: string }) {
  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface" data-deals-list>
      <div className={`grid grid-cols-1 gap-x-3 border-b border-border px-3 py-2 text-meta text-subtle ${GRID}`}>
        <h2 className="text-body font-semibold text-text" data-list-heading>
          {heading} <span className="text-meta font-normal text-subtle">{rows.length}</span>
        </h2>
        <span aria-hidden className="hidden self-center md:block">Source</span>
        <span aria-hidden className="hidden self-center md:block">Stage</span>
        <span aria-hidden className="hidden self-center md:block">Added</span>
        <span aria-hidden className="hidden self-center md:block">Last emailed</span>
        <span aria-hidden className="hidden self-center md:block">Next date</span>
      </div>
      <ul aria-label={`${heading} projects`} className="divide-y divide-border">
        {rows.map((r, i) => {
          const tier = r.facts?.tier ?? 1
          const prevTier = i > 0 ? (rows[i - 1]?.facts?.tier ?? 1) : null
          const groupHead = tier !== prevTier ? (
            <li key={`group-${tier}`} className="bg-canvas px-3 py-1.5 text-meta font-semibold text-muted" data-deal-group={tier}>
              {TIER_LABEL[tier] ?? 'Other'} <span className="font-normal text-subtle">{rows.filter((x) => (x.facts?.tier ?? 1) === tier).length}</span>
            </li>
          ) : null
          const f = r.facts
          const added = day(f?.addedAt, timeZone)
          const emailed = day(f?.lastEmailedAt, timeZone)
          const next = day(f?.nextAt, timeZone)
          const nextLine = next ? `${f?.nextLabel ?? 'Next'} ${next}` : 'Nothing scheduled'
          const replied = day(f?.lastReplyAt, timeZone)
          return [
            groupHead,
            <li key={r.key} data-deal-row>
              <button
                type="button"
                onClick={r.onOpen}
                disabled={r.pending}
                className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 px-3 py-3 text-left transition-colors hover:bg-canvas disabled:opacity-60 ${GRID}`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-body-sm font-semibold text-text">{r.title}</span>
                  <span className="block truncate text-meta text-muted">{f?.email ?? 'No email yet'}</span>
                  {f?.about ? <span className="block truncate text-meta text-subtle">{f.about}</span> : null}
                </span>
                <span className="justify-self-end md:hidden">
                  <StageTag stage={f?.stage ?? 'No stage'} />
                </span>
                <span className="hidden min-w-0 text-meta text-muted md:block">
                  <span className="block truncate">{f?.source ?? 'Unknown'}</span>
                  {replied ? <span className="block font-semibold text-text">Replied {replied}</span> : null}
                </span>
                <span className="hidden md:block">
                  <StageTag stage={f?.stage ?? 'No stage'} />
                </span>
                <span className="hidden text-meta text-muted md:block">{added ?? ''}</span>
                <span className="hidden text-meta text-muted md:block">{emailed ?? 'Not yet'}</span>
                <span className="hidden text-meta text-muted md:block">{nextLine}</span>
                {/* On a phone the facts fold into one line under the name. */}
                <span className="col-span-2 flex flex-wrap gap-x-3 text-meta text-muted md:hidden">
                  <span>{f?.source ?? 'Unknown'}</span>
                  {replied ? <span className="font-semibold text-text">Replied {replied}</span> : null}
                  {added ? <span>Added {added}</span> : null}
                  <span>{emailed ? `Emailed ${emailed}` : 'Not emailed'}</span>
                  <span>{nextLine}</span>
                </span>
              </button>
            </li>,
          ]
        })}
      </ul>
    </div>
  )
}
