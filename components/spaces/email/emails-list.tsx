'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Mail, Search } from 'lucide-react'
import { Input } from '@/components/ui/field'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { EmptyState } from '@/components/ui/empty-state'
import { buttonClasses } from '@/components/ui/button'
import { StatusChip, type StatusTone } from '@/components/admin/status'
import { DataTable } from '@/components/admin/data-table'
import { LocalTime } from './local-time'
import { EmailRowMenu } from './email-menu'
import {
  EMAIL_LIST_TABS,
  EMAIL_ROW_LABEL,
  filterEmailRows,
  type EmailListRow,
  type EmailListTab,
  type EmailRowStatus,
} from '@/lib/spaces/email-list-core'

// THE ONE EMAILS LIST (EMAIL-151, plan 3.3, screens D2 / P2 / D2f / D2h). Campaigns and sequence emails in one
// list: All, Drafts, Scheduled, Sent, In a sequence, and a search over the subject. Each row opens where that
// email lives (the writer for a draft, the full list for a sent or scheduled one, Automation for a sequence
// email), so the list adds no new write path. Times render in the viewer's zone (LocalTime).

function tone(s: EmailRowStatus): StatusTone {
  if (s === 'sent' || s === 'on') return 'success'
  if (s === 'scheduled' || s === 'sending') return 'info'
  if (s === 'failed') return 'danger'
  return 'neutral'
}

export function EmailsList({
  spaceId,
  slug,
  rows,
  readOnly,
  veraOn = false,
}: {
  spaceId: string
  slug: string
  rows: EmailListRow[]
  readOnly: boolean
  /** EMAIL-175 (D2): "Ask Vera to draft" beside New email, when Vera may write first drafts. */
  veraOn?: boolean
}) {
  const [tab, setTab] = useState<EmailListTab>('all')
  const [query, setQuery] = useState('')
  const shown = useMemo(() => filterEmailRows(rows, tab, query), [rows, tab, query])
  const base = `/spaces/${slug}/settings/email`

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={Mail}
        title="Nothing here yet"
        description="Open a blank email, or start from an event invite, a news note, a welcome or a win back."
        action={readOnly ? undefined : <Link href={`${base}?new=1`} className={buttonClasses('primary', 'md')}>Blank email</Link>}
      />
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl label="Show emails" value={tab} onChange={setTab} segments={EMAIL_LIST_TABS} />
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
          <Input
            type="search"
            aria-label="Search emails"
            placeholder="Search emails"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-8"
          />
        </div>
        {!readOnly && veraOn && <Link href={`${base}#vera`} className={buttonClasses('secondary', 'md')}>Ask Vera to draft</Link>}
        {!readOnly && <Link href={`${base}?new=1`} className={buttonClasses('primary', 'md')}>New email</Link>}
      </div>

      {shown.length === 0 ? (
        <EmptyState
          icon={Search}
          title={query.trim() ? `No emails match ${query.trim()}` : 'No emails here'}
          description={query.trim() ? 'Try a word from the subject.' : 'Pick another filter to see more.'}
          action={
            query.trim() ? (
              <button type="button" className={buttonClasses('secondary', 'md')} onClick={() => setQuery('')}>Clear search</button>
            ) : undefined
          }
        />
      ) : (
        <div aria-live="polite">
          {/* D2: a table from tablet width up, with the menu always showing in its own column. */}
          <div className="hidden md:block">
            <DataTable
              caption="Emails"
              rows={shown}
              getRowId={(r) => r.key}
              rowHref={(r) => r.href}
              columns={[
                {
                  key: 'email',
                  header: 'Email',
                  render: (r) => (
                    <span className="block min-w-0">
                      <span className="block truncate font-semibold text-text">{r.subject}</span>
                      <span className="block truncate text-meta text-muted">{r.detail}</span>
                    </span>
                  ),
                },
                { key: 'status', header: 'Status', render: (r) => <StatusChip tone={tone(r.status)}>{EMAIL_ROW_LABEL[r.status]}</StatusChip> },
                { key: 'when', header: 'When', render: (r) => <WhenCell row={r} /> },
                { key: 'clicked', header: 'Clicked', align: 'right', render: (r) => (r.clicked === null ? '' : r.clicked.toLocaleString()) },
                { key: 'replied', header: 'Replied', align: 'right', render: (r) => (r.replied === null ? '' : r.replied.toLocaleString()) },
                ...(readOnly
                  ? []
                  : [{ key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right' as const, render: (r: EmailListRow) => <EmailRowMenu spaceId={spaceId} slug={slug} row={r} /> }]),
              ]}
            />
          </div>
        <ul className="divide-y md:hidden divide-border rounded-card border border-border bg-surface lift-1">
          {shown.map((r) => (
            <li key={r.key} className="flex items-center gap-2 pr-3">
              <Link href={r.href} className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 hover:bg-surface-elevated">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body-sm font-semibold text-text">{r.subject}</span>
                  <span className="block text-meta text-muted">
                    {r.detail}
                    {r.at && (
                      <>
                        {' · '}
                        {r.status === 'draft' || r.status === 'failed' ? 'Edited ' : r.status === 'sent' ? 'Sent ' : 'Sends '}
                        <LocalTime iso={r.at} />
                      </>
                    )}
                    {r.status === 'on' || r.status === 'off' ? ' · Ongoing' : ''}
                  </span>
                </span>
                {r.clicked !== null && (
                  <span className="shrink-0 text-meta text-muted">
                    {r.clicked.toLocaleString()} clicked
                    {r.replied !== null ? `, ${r.replied.toLocaleString()} replied` : ''}
                  </span>
                )}
                <StatusChip tone={tone(r.status)}>{EMAIL_ROW_LABEL[r.status]}</StatusChip>
              </Link>
              {!readOnly && <EmailRowMenu spaceId={spaceId} slug={slug} row={r} />}
            </li>
          ))}
        </ul>
        </div>
      )}
    </div>
  )
}

/** The When cell: "Edited", "Sends" or "Sent" and the time in the viewer's zone; a sequence email is ongoing. */
function WhenCell({ row }: { row: EmailListRow }) {
  if (row.status === 'on' || row.status === 'off') return <span className="text-muted">Ongoing</span>
  if (!row.at) return null
  const word = row.status === 'draft' || row.status === 'failed' ? 'Edited' : row.status === 'sent' ? 'Sent' : 'Sends'
  return (
    <span className="text-muted">
      {word} <LocalTime iso={row.at} />
    </span>
  )
}
