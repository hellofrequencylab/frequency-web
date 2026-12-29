import { HOME_TZ } from '@/lib/time/home-zone'
import { notFound, redirect } from 'next/navigation'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { isPlatformSpace } from '@/lib/spaces/platform-email'
import { loadEmailResults } from '@/lib/spaces/email-results'
import { loadEmailResult } from '@/lib/spaces/email-result'
import { resultsTotals } from '@/lib/spaces/email-results-core'
import { sentLine } from '@/lib/spaces/email-result-core'
import { getSpaceEmailStats } from '@/lib/spaces/email-analytics'
import { sendingHealth } from '@/lib/spaces/email-health-core'
import { EmailResultScreen, ResultsScreen, type ResultsListRow } from '@/components/frequency/email/results'
import { EmailLoadFailed } from '@/components/frequency/email/home'
import { envFlag } from '@/lib/env/string'

// RESULTS' TWO SCREENS (EMAIL-197, canvas D8 / P8), drawn by the Email app's one path route ([...path]/page.tsx).

/** RESULTS (/email/results, canvas D8 "All results" / P8h). The rows are the old Results view's read (sent emails,
 *  what each brought, clicks, linked replies); the second line is made here in the Space's time zone. */
export async function EmailResultsList({ slug }: { slug: string }) {
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const { space, readOnly } = app
  const [rows, stats] = await Promise.all([loadEmailResults(space.id, space.slug, !readOnly).catch(() => null), getSpaceEmailStats(space.id).catch(() => null)])
  if (!rows) return <EmailLoadFailed title="Results" what="your results" />
  const tz = space.timeZone ?? HOME_TZ
  const list: ResultsListRow[] = rows.map((r) => ({
    key: r.key,
    subject: r.subject,
    line: r.key === 'automatic' ? 'Sequence emails' : sentLine(r.sentAt, r.recipients ?? 0, tz),
    brought: r.brought,
    clicked: r.clicked,
    replied: r.replied,
  }))
  return <ResultsScreen slug={space.slug} rows={list} totals={resultsTotals(rows)} health={stats ? sendingHealth(stats) : null} />
}

/** ONE EMAIL'S RESULTS (/email/results/<id>, canvas D8 / P8). A draft or a scheduled email has no results yet, so
 *  it opens the Emails list instead. */
export async function EmailResultOne({ slug, id }: { slug: string; id: string }) {
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const { space, readOnly } = app
  const view = await loadEmailResult(space.id, id, !readOnly, space.timeZone ?? null).catch(() => undefined)
  if (view === undefined) return <EmailLoadFailed title="Results" what="this email's results" />
  if (view === null) redirect(`/spaces/${space.slug}/email/emails`)
  // EMAIL-221: a follow-up aims at a Space audience; Frequency's own emails send to platform lists instead.
  const canFollowUp = !readOnly && !(await isPlatformSpace(space.id).catch(() => true))
  return <EmailResultScreen spaceId={space.id} slug={space.slug} view={view} readOnly={readOnly} canFollowUp={canFollowUp} vera={envFlag('EMAIL_VERA_COMPOSE_ENABLED')} />
}

// RESULTS, LOADING (EMAIL-197, canvas D8 / P8 "Loading"): the frame stays and the numbers draw as skeletons.
export function EmailResultsLoading() {
  const bars = [0, 1, 2, 3]
  return (
    <>
      <main className="main em-donly" aria-busy="true">
        {/* header-ok: the Email app draws its own handoff canvas frame (kit-email .head), not the app PageHeading */}
        <header className="head"><div className="v em-g12"><h1 className="h1">Results</h1></div></header>
        <div className="card pad v em-g12"><span className="sk em-aulsk" />{bars.map((b) => <span key={b} className="sk em-aulsk" />)}</div>
      </main>
      <main className="main em-ponly" aria-busy="true">
        {/* header-ok: the Email app draws its own handoff canvas frame (kit-email .head), not the app PageHeading */}
        <header className="f sb em-phead"><h1 className="h1">Results</h1></header>
        <div className="em-pbody">{bars.map((b) => <span key={b} className="sk em-aulsk" />)}</div>
      </main>
      <p className="sr-only" role="status">Loading your results</p>
    </>
  )
}
