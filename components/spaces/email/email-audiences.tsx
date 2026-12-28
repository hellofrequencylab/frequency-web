import Link from 'next/link'
import { Users } from 'lucide-react'
import { buttonClasses } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { ALWAYS_LEFT_OUT, AUDIENCE_KIND_LABEL, audienceCountLine, audienceViewHref, emailAudienceHref, personInitials } from '@/lib/spaces/email-audiences-core'
import type { EmailAudiencesView } from '@/lib/spaces/email-audiences'
import { AudienceEditor } from '@/components/spaces/email/audience-editor'

// EMAIL AUDIENCES (EMAIL-154, plan 3.4, screens D7 / D7a / D7f / P10). Every list this Space can email on
// the left, the picked one on the right: how many people get it today, what the list is, who is always left
// out, and "Email these people". Every count is the send's own eligibility read, so it already leaves out
// unsubscribed, bounced, spam-marked and do-not-contact people. EMAIL-186 adds New audience and Edit rules (D7b)
// behind EMAIL_AUDIENCE_EDITOR_ENABLED. Composed from Badge, EmptyState and button tokens; plain words, no dashes.

export function EmailAudiences({
  slug,
  view,
  readOnly,
  editor,
}: {
  slug: string
  view: EmailAudiencesView
  readOnly: boolean
  /** EMAIL-186 (D7b): set when the New audience editor is on and the viewer may save audiences. */
  editor?: { spaceId: string }
}) {
  const { entries, picked } = view
  const newAudience = editor && !readOnly ? (
    <div className="mb-6 flex justify-end">
      <AudienceEditor spaceId={editor.spaceId} slug={slug} choices={view.choices} trigger="new" />
    </div>
  ) : null
  if (entries.length === 0 || !picked) {
    return <EmptyState icon={Users} title="No audiences yet" description="Once people join, follow or come to an event, your lists show here." />
  }
  const s = picked.summary
  const counted = s.state === 'available' || s.state === 'capped'
  const left = counted ? s.excluded.unsubscribed + s.excluded.muted + s.excluded.suppressed + s.excluded.unknownConsent : 0
  const bad = counted ? s.excluded.invalid + s.excluded.duplicate : 0
  const hasSaved = entries.some((e) => e.kind === 'saved')
  return (
    <>
    {newAudience}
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
            {counted && s.eligible === 0 ? (
              <p className="text-body-sm text-muted">{audienceCountLine(0)}</p>
            ) : counted ? (
              // EMAIL-179 (D7): the count leads, large, the way the screen shows it.
              <p role="status" className="flex items-baseline gap-3 pt-2">
                <span className="text-display-h3 font-semibold tabular-nums text-text">{s.eligible.toLocaleString()}</span>
                <span className="text-body-sm text-muted">{s.eligible === 1 ? 'person gets it today' : 'people get it today'}</span>
              </p>
            ) : (
              <p className="text-body-sm text-muted">We could not count this list just now. Try again in a minute.</p>
            )}
          </div>
          {!readOnly && counted && s.eligible > 0 && (
            <Link href={emailAudienceHref(slug, picked.key)} className={buttonClasses('primary', 'md')}>
              Email these people
            </Link>
          )}
        </div>
        {editor && !readOnly && picked.edit && (
          <AudienceEditor
            key={picked.key}
            spaceId={editor.spaceId}
            slug={slug}
            choices={view.choices}
            initial={{ id: picked.edit.id, name: picked.label, rows: picked.edit.rows }}
            trigger="edit"
          />
        )}
        {picked.rules.length > 0 ? (
          <ul aria-label="Who is in it" className="divide-y divide-border border-y border-border">
            {picked.rules.map((r) => (
              <li key={r.lead} className="flex flex-wrap items-center gap-3 py-4">
                <span className="text-body text-muted">{r.lead}</span>
                <Badge tone="neutral">{r.value}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-text">{picked.about}</p>
        )}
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
        {picked.people.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-body-sm font-semibold text-text">Some of the people on it</h3>
            <ul className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
              {picked.people.map((p) => (
                <li key={p.contactId} className="flex min-w-0 items-center gap-3 py-2">
                  <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-pill bg-surface-elevated text-meta font-semibold text-text">
                    {personInitials(p.name, p.email)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-body-sm font-semibold text-text">{p.name ?? p.email}</span>
                    {p.name && <span className="block truncate text-meta text-muted">{p.email}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
    </>
  )
}
