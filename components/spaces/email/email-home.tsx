import Link from 'next/link'
import { buttonClasses } from '@/components/ui/button'
import { SectionHeader } from '@/components/ui/section-header'
import { StatCard } from '@/components/ui/stat-card'
import { StatusChip } from '@/components/admin/status'
import { EMAIL_STARTS } from '@/lib/spaces/email-starts'
import type { EmailHome as EmailHomeData } from '@/lib/spaces/email-home'
import { VeraAskBox } from './vera-ask-box'
import { VoiceDraft } from './voice-input'

// EMAIL HOME (EMAIL-150, plan 3.1, screens D1 / P1 / D1b / D1c). The Space owner's first view of Email:
// start an email, then what needs you, what is coming up, what your emails brought and Autopilot. Every
// row is a link into a surface that already exists (the writer, the Automation page), so Home adds no new
// write path. Composed from SectionHeader, StatCard and button tokens; plain words, no dashes.

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`

function when(iso: string, timeZone: string | null): string {
  try {
    return new Date(iso).toLocaleString('en-US', {
      weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
      ...(timeZone ? { timeZone } : {}),
    })
  } catch {
    return ''
  }
}

export function EmailHome({
  spaceId,
  slug,
  home,
  timeZone,
  readOnly,
  vera = false,
  voice = false,
  moments,
}: {
  spaceId: string
  slug: string
  home: EmailHomeData
  timeZone: string | null
  readOnly: boolean
  /** EMAIL-152: "Tell Vera what you want to send", behind EMAIL_VERA_COMPOSE_ENABLED. */
  vera?: boolean
  /** EMAIL-161: speak into the Vera box, behind EMAIL_VOICE_DRAFT_ENABLED. */
  voice?: boolean
  /** EMAIL-158: "Good moments to write", rendered under the start, behind EMAIL_MOMENTS_ENABLED. */
  moments?: React.ReactNode
}) {
  const base = `/spaces/${slug}/settings/email`
  const automation = `/spaces/${slug}/settings/automation`
  const needs = (home.failed ? 1 : 0) + (home.waiting > 0 ? 1 : 0)
  const b = home.brought

  return (
    <div className="space-y-8">
      <section aria-labelledby="email-home-start">
        {home.firstVisit ? (
          <>
            <h2 id="email-home-start" className="text-card-title text-text">What do you want to send first?</h2>
            <p className="mt-1 text-body-sm text-muted">Pick a start. You write it, and you decide what goes out.</p>
          </>
        ) : (
          <h2 id="email-home-start" className="sr-only">Start an email</h2>
        )}
        {vera && !readOnly && (
          <div id="vera" className="mt-4 scroll-mt-24 rounded-card border border-border bg-surface p-4 lift-1">
            <VoiceDraft on={voice}>
              <VeraAskBox spaceId={spaceId} slug={slug} />
            </VoiceDraft>
          </div>
        )}
        <p className="mt-3 text-meta text-muted">Or start from</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {EMAIL_STARTS.map((s) => (
            <li key={s.kind}>
              {readOnly ? (
                <span className={buttonClasses('secondary', 'md')} aria-disabled="true">{s.label}</span>
              ) : (
                <Link href={`${base}?start=${s.kind}`} className={buttonClasses('secondary', 'md')}>{s.label}</Link>
              )}
            </li>
          ))}
        </ul>
        {home.firstVisit && home.reach !== null && (
          <p className="mt-4 text-body-sm text-muted">
            {plural(home.reach, 'person', 'people')} can get your email. Your footer and unsubscribe link are added for you.
          </p>
        )}
      </section>

      {moments}

      <section aria-labelledby="email-home-needs">
        <SectionHeader id="email-home-needs" title="Needs you" count={needs || undefined} />
        {needs === 0 ? (
          <div className="rounded-card border border-border bg-surface px-4 py-4 lift-1">
            <p className="text-body-sm font-semibold text-text">Nothing needs you right now</p>
            <p className="text-meta text-muted">Approvals, held emails and failed sends show up here.</p>
          </div>
        ) : (
          <ul className="divide-y divide-border rounded-card border border-border bg-surface lift-1">
            {home.waiting > 0 && (
              <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-body-sm font-semibold text-text">{plural(home.waiting, 'Autopilot email')} waiting for your OK</p>
                  <p className="text-meta text-muted">Each one waits up to 48 hours, then it is let go.</p>
                </div>
                <Link href={`${automation}#waiting`} className={buttonClasses('secondary', 'md')}>Review</Link>
              </li>
            )}
            {home.failed && (
              <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-body-sm font-semibold text-text">{home.failed.subject || 'An email'} did not send</p>
                  <p className="text-meta text-muted">{home.failed.reason || 'It stopped before everyone got it.'} Nobody will get it twice.</p>
                </div>
                {!readOnly && (
                  <Link href={`${base}?edit=${encodeURIComponent(home.failed.id)}`} className={buttonClasses('secondary', 'md')}>
                    See why
                  </Link>
                )}
              </li>
            )}
          </ul>
        )}
      </section>

      {home.comingUp.length > 0 && (
        <section aria-labelledby="email-home-coming">
          <SectionHeader
            id="email-home-coming"
            title="Coming up"
            action={<Link href={`${base}?view=emails`} className={buttonClasses('ghost', 'md')}>All emails</Link>}
          />
          <ul className="divide-y divide-border rounded-card border border-border bg-surface lift-1">
            {home.comingUp.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-body-sm font-semibold text-text">{c.subject || 'Untitled email'}</p>
                  <p className="text-meta text-muted">
                    {when(c.at, timeZone)}
                    {c.people > 0 ? `, to ${plural(c.people, 'person', 'people')}` : ''}
                  </p>
                </div>
                <StatusChip tone="info">Scheduled</StatusChip>
              </li>
            ))}
          </ul>
        </section>
      )}

      {b && (
        <section aria-labelledby="email-home-results">
          <SectionHeader id="email-home-results" title="What your emails brought" />
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
            <StatCard label="RSVPs" value={b.rsvps.toLocaleString()} />
            <StatCard label="Bookings" value={b.bookings.toLocaleString()} />
            <StatCard label="Joins" value={b.joins.toLocaleString()} />
            <StatCard label="Clicked" value={b.clicks.toLocaleString()} />
          </div>
          <p className="mt-3 text-meta text-muted">Last 90 days, counted when someone clicks an email and then acts within 7 days.</p>
        </section>
      )}

      {home.sequences.length > 0 && (
        <section aria-labelledby="email-home-sequences">
          <SectionHeader
            id="email-home-sequences"
            title="Sequences running"
            action={<Link href={automation} className={buttonClasses('ghost', 'md')}>See all</Link>}
          />
          <ul className="divide-y divide-border rounded-card border border-border bg-surface lift-1">
            {home.sequences.map((q) => (
              <li key={q.id}>
                <Link href={`${automation}?sequence=${encodeURIComponent(q.id)}`} className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 hover:bg-surface-elevated">
                  <span className="min-w-0">
                    <span className="block truncate text-body-sm font-semibold text-text">{q.name || 'Untitled sequence'}</span>
                    <span className="block text-meta text-muted">{q.personal ? 'Personal, Tue to Thu mornings' : plural(q.emails, 'email')}</span>
                  </span>
                  <StatusChip tone="success">On</StatusChip>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {home.autopilot && (
        <section aria-labelledby="email-home-autopilot">
          <SectionHeader
            id="email-home-autopilot"
            title="Autopilot"
            action={<Link href={automation} className={buttonClasses('ghost', 'md')}>Change</Link>}
          />
          <p className="text-body-sm text-muted">
            {home.autopilot.on === 0
              ? 'No follow-ups are on yet.'
              : `${plural(home.autopilot.on, 'follow-up')} on. ${home.autopilot.asksFirst ? 'Each one asks you first.' : 'They send on their own.'}`}
          </p>
        </section>
      )}

      {!readOnly && (
        <p className="text-body-sm">
          <Link href={`${base}?view=emails`} className="font-medium text-primary-strong underline-offset-2 hover:underline">
            See every email
          </Link>
        </p>
      )}
    </div>
  )
}
