import { notFound, redirect } from 'next/navigation'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { loadEmailResults } from '@/lib/spaces/email-results'
import { resultsTotals } from '@/lib/spaces/email-results-core'
import { sentLine } from '@/lib/spaces/email-result-core'
import { ResultsScreen, type ResultsListRow } from '@/components/frequency/email/results'
import { EmailLoadFailed } from '@/components/frequency/email/home'

// RESULTS (EMAIL-197, canvas D8 "All results" / P8h). The rows are the old Results view's read (sent emails, what each
// brought, clicks, linked replies); the second line is made here in the Space's time zone.

export const metadata = { title: 'Results' }

export default async function EmailAppResultsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const { space, readOnly } = app
  const rows = await loadEmailResults(space.id, space.slug, !readOnly).catch(() => null)
  if (!rows) return <EmailLoadFailed title="Results" what="your results" />
  const tz = space.timeZone ?? 'America/Los_Angeles'
  const list: ResultsListRow[] = rows.map((r) => ({
    key: r.key,
    subject: r.subject,
    line: r.key === 'automatic' ? 'Sequence emails' : sentLine(r.sentAt, r.recipients ?? 0, tz),
    brought: r.brought,
    clicked: r.clicked,
    replied: r.replied,
  }))
  return <ResultsScreen slug={space.slug} rows={list} totals={resultsTotals(rows)} />
}
