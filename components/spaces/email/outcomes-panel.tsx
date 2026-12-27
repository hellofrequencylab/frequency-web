import { loadSpaceEmailOutcomes } from '@/lib/spaces/email-outcomes'
import { SectionHeader } from '@/components/ui/section-header'
import { StatCard } from '@/components/ui/stat-card'

// EMAIL-133: what a Space's emails brought (RSVPs, bookings, joins, purchases), before opens and
// clicks. A self-fetching Server Component beside the deliverability panel. It reads
// loadSpaceEmailOutcomes, which is gated and fail-safe, so it renders nothing for a caller who may not
// read the Space's email or a Space with no clicks yet. Composed from SectionHeader + StatCard + tokens.

const money = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: cents % 100 ? 2 : 0 })

function brought(r: { rsvps: number; bookings: number; joins: number; purchases: number }): string {
  const parts = [
    r.rsvps && `${r.rsvps} RSVP${r.rsvps === 1 ? '' : 's'}`,
    r.bookings && `${r.bookings} booking${r.bookings === 1 ? '' : 's'}`,
    r.joins && `${r.joins} join${r.joins === 1 ? '' : 's'}`,
    r.purchases && `${r.purchases} purchase${r.purchases === 1 ? '' : 's'}`,
  ].filter(Boolean)
  return parts.join(', ')
}

export async function OutcomesPanel({ spaceId }: { spaceId: string }) {
  const { rows, clicks } = await loadSpaceEmailOutcomes(spaceId)
  if (clicks === 0) return null
  const sum = (k: 'rsvps' | 'bookings' | 'joins' | 'purchases' | 'purchaseCents') => rows.reduce((n, r) => n + r[k], 0)

  return (
    <section aria-labelledby="space-email-outcomes">
      <SectionHeader id="space-email-outcomes" title="What your emails brought" />
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <StatCard label="RSVPs" value={sum('rsvps').toLocaleString()} />
        <StatCard label="Bookings" value={sum('bookings').toLocaleString()} />
        <StatCard label="Joins" value={sum('joins').toLocaleString()} />
        <StatCard label="Purchases" value={sum('purchases') ? money(sum('purchaseCents')) : '0'} />
      </div>
      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-border rounded-card border border-border bg-surface lift-1">
          {rows.map((r) => (
            <li key={r.campaignId ?? 'automatic'} className="flex items-center justify-between gap-4 px-4 py-3">
              <p className="min-w-0 truncate text-body-sm font-semibold text-text">
                {r.campaignId ? r.subject || 'Untitled email' : 'Automatic emails'}
              </p>
              <p className="shrink-0 text-meta text-muted">{brought(r)}</p>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-meta text-muted">
        Counted when someone clicks one of your emails and then does this within 7 days, over the last 90 days. People who come back another way are not counted.
      </p>
    </section>
  )
}
