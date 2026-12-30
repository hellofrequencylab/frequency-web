import 'server-only'
import { SectionHeader } from '@/components/ui/section-header'
import { readReturningVisitors } from './scan-outcomes'

export async function ReturnVisits({ spaceId, from, until, days }: {
  spaceId: string; from: string; until: string; days: number
}) {
  const report = await readReturningVisitors(spaceId, from, until).catch(() => null)
  if (!report) return null
  const figures = [{ label: 'Space page', counts: report.page }]
  if (report.events) figures.push({ label: 'Check-ins', counts: report.visits })
  return (
    <section aria-labelledby="return-visits" className="mt-8">
      <SectionHeader id="return-visits" title={`People who came back, last ${days} days`} />
      <dl className="grid gap-3 sm:grid-cols-2">
        {figures.map(({ label, counts }) => (
          <div key={label} className="rounded-card border border-border p-4">
            <dt className="text-body-sm text-muted">{label}</dt>
            <dd className="font-semibold tabular-nums">
              {counts ? `${counts.repeat} of ${counts.total} returned on another day` : 'A complete count is unavailable.'}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-meta text-muted">
        Each count includes people we can recognize on two or more days, with or without a scan.
        Page views use UTC days and exclude your own visits.
        {report.events && ` Check-ins use your Space’s local days and include event attendance${report.regulars ? ' and Regulars visits' : ''}.`}
        {' '}We never guess whether two anonymous visits came from the same person.
      </p>
    </section>
  )
}
