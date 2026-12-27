import Link from 'next/link'
import { BarChart3 } from 'lucide-react'
import { StatCard } from '@/components/ui/stat-card'
import { EmptyState } from '@/components/ui/empty-state'
import { LocalTime } from './local-time'
import { resultsTotals, type ResultsRow } from '@/lib/spaces/email-results-core'

// EMAIL RESULTS (EMAIL-153, plan 3.5, screens D8h / P8h / S6). Leads with what emails brought, then clicks and
// replies, then every sent email in one list with the same three numbers. Each row opens where the email
// lives. Read only. Composed from StatCard, EmptyState and tokens; plain words, no dashes.

export function EmailResults({ rows }: { rows: ResultsRow[] }) {
  if (rows.length === 0) {
    return (
      <EmptyState
        icon={BarChart3}
        title="No results yet"
        description="Once you send an email, what it brought shows here: RSVPs, bookings, joins and purchases, then clicks and replies."
      />
    )
  }
  const t = resultsTotals(rows)
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <StatCard label="RSVPs, bookings, joins and purchases" value={t.brought.toLocaleString()} />
        <StatCard label="Clicked" value={t.clicked.toLocaleString()} />
        {t.replied !== null && <StatCard label="Replied" value={t.replied.toLocaleString()} />}
      </div>
      <ul className="divide-y divide-border rounded-card border border-border bg-surface lift-1">
        {rows.map((r) => (
          <li key={r.key}>
            <Link href={r.href} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 hover:bg-surface-elevated">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body-sm font-semibold text-text">{r.subject}</span>
                <span className="block text-meta text-muted">
                  {r.sentAt ? (
                    <>
                      Sent <LocalTime iso={r.sentAt} />
                      {r.recipients !== null ? ` to ${r.recipients.toLocaleString()} ${r.recipients === 1 ? 'person' : 'people'}` : ''}
                    </>
                  ) : (
                    'Your sequences and Autopilot'
                  )}
                </span>
              </span>
              <span className="shrink-0 text-right text-meta">
                <span className="block font-semibold text-text">{r.broughtLine || 'Nothing yet'}</span>
                {r.clicked !== null && (
                  <span className="block text-muted">
                    {r.clicked.toLocaleString()} clicked{r.replied !== null ? `, ${r.replied.toLocaleString()} replied` : ''}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-meta text-muted">
        What emails brought is counted over the last 90 days, when someone clicks an email and then acts within 7 days. People who come back another way are not counted.
      </p>
    </div>
  )
}
