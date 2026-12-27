import Link from 'next/link'
import { Users } from 'lucide-react'
import { buttonClasses } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { ALWAYS_LEFT_OUT, AUDIENCE_KIND_LABEL, audienceCountLine, audienceViewHref, emailAudienceHref } from '@/lib/spaces/email-audiences-core'
import type { EmailAudiencesView } from '@/lib/spaces/email-audiences'

// EMAIL AUDIENCES (EMAIL-154, plan 3.4, screens D7 / D7a / D7f / P10). Every list this Space can email on
// the left, the picked one on the right: how many people get it today, what the list is, who is always left
// out, and "Email these people". Every count is the send's own eligibility read, so it already leaves out
// unsubscribed, bounced, spam-marked and do-not-contact people. Read only; saving a new audience stays in
// the writer's picker. Composed from Badge, EmptyState and button tokens; plain words, no dashes.

export function EmailAudiences({ slug, view, readOnly }: { slug: string; view: EmailAudiencesView; readOnly: boolean }) {
  const { entries, picked } = view
  if (entries.length === 0 || !picked) {
    return <EmptyState icon={Users} title="No audiences yet" description="Once people join, follow or come to an event, your lists show here." />
  }
  const s = picked.summary
  const counted = s.state === 'available' || s.state === 'capped'
  const left = counted ? s.excluded.unsubscribed + s.excluded.muted + s.excluded.suppressed + s.excluded.unknownConsent : 0
  const bad = counted ? s.excluded.invalid + s.excluded.duplicate : 0
  const hasSaved = entries.some((e) => e.kind === 'saved')
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      <nav aria-label="Audiences" className="space-y-3">
        <ul className="divide-y divide-border rounded-card border border-border bg-surface lift-1">
          {entries.map((e) => {
            const active = e.key === picked.key
            return (
              <li key={e.key}>
                <Link
                  href={audienceViewHref(slug, e.key)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-11 items-center justify-between gap-3 px-4 py-3 hover:bg-surface-elevated ${active ? 'bg-primary-bg' : ''}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body-sm font-semibold text-text">{e.label}</span>
                    <span className="block text-meta text-muted">{AUDIENCE_KIND_LABEL[e.kind]}</span>
                  </span>
                  {e.eligible !== null && <span className="shrink-0 text-body-sm font-semibold text-text">{e.eligible.toLocaleString()}</span>}
                </Link>
              </li>
            )
          })}
        </ul>
        {!hasSaved && (
          <p className="text-meta text-muted">
            Save your own groups: when you pick the same people twice in the writer, save them as an audience and they show here.
          </p>
        )}
      </nav>

      <section aria-labelledby="audience-title" className="space-y-5 rounded-card border border-border bg-surface p-5 lift-1">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <Badge tone="neutral">{AUDIENCE_KIND_LABEL[picked.kind]}</Badge>
            <h2 id="audience-title" className="text-card-title text-text">{picked.label}</h2>
            <p className="text-body-sm text-muted">{counted ? audienceCountLine(s.eligible) : 'We could not count this list just now. Try again in a minute.'}</p>
          </div>
          {!readOnly && counted && s.eligible > 0 && (
            <Link href={emailAudienceHref(slug, picked.key)} className={buttonClasses('primary', 'md')}>
              Email these people
            </Link>
          )}
        </div>
        <p className="text-body text-text">{picked.about}</p>
        {counted && s.state === 'capped' && s.cappedAt !== undefined && (
          <p className="text-body-sm text-muted">This Space has more contacts than one email reads. Counts cover the first {s.cappedAt.toLocaleString()}.</p>
        )}
        {counted && (left > 0 || bad > 0) && (
          <p className="text-body-sm text-muted">
            {s.matched.toLocaleString()} {s.matched === 1 ? 'person is' : 'people are'} on this list.
            {left > 0 ? ` ${left.toLocaleString()} said no to email or cannot get it.` : ''}
            {bad > 0 ? ` ${bad.toLocaleString()} ${bad === 1 ? 'is a repeat or not a real address' : 'are repeats or not real addresses'}.` : ''}
          </p>
        )}
        <p className="rounded-control bg-canvas px-4 py-3 text-body-sm text-text">
          <span className="font-semibold">Always left out:</span> {ALWAYS_LEFT_OUT}
        </p>
      </section>
    </div>
  )
}
