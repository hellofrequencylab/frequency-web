import { notFound, redirect } from 'next/navigation'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { loadSequenceList, loadSequenceView } from '@/lib/spaces/email-sequences'
import { NewSequenceScreen, SequencesScreen } from '@/components/frequency/email/sequences'
import { SequenceScreen } from '@/components/frequency/email/sequence'
import { EmailLoadFailed } from '@/components/frequency/email/home'

// SEQUENCES' THREE SCREENS (EMAIL-194, canvas D6 / P7), drawn by the Email app's one path route ([...path]/page.tsx).

/** SEQUENCES (/email/sequences). The Space's sequences, from the same reads the Automation page uses. A Space
 *  without the automation function sees the same lock as before (its old page explains the plan). */
export async function EmailSequencesList({ slug }: { slug: string }) {
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const rows = await loadSequenceList(app.space.id)
  if (!rows) return <EmailLoadFailed title="Sequences" what="your sequences" />
  return <SequencesScreen slug={app.space.slug} rows={rows} readOnly={app.readOnly} />
}

/** A NEW SEQUENCE (/email/sequences/new, canvas D6 "New and empty"): pick the moment that starts it, then Draft it. */
export async function EmailSequenceNew({ slug }: { slug: string }) {
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  if (app.readOnly) redirect(`/spaces/${app.space.slug}/email/sequences`)
  return <NewSequenceScreen spaceId={app.space.id} slug={app.space.slug} />
}

/** ONE SEQUENCE (/email/sequences/<id>): what starts it, each wait and email with its results, the RSVP check, the
 *  stop rules, and the picked email beside it. Not this Space's, or unreadable: back to the list. */
export async function EmailSequenceOne({ slug, id }: { slug: string; id: string }) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const { space, readOnly } = app
  const view = await loadSequenceView(space.id, id)
  if (!view) redirect(`/spaces/${space.slug}/email/sequences`)
  const brand = space.brandName ?? space.name
  return (
    <SequenceScreen
      key={view.sequence.id}
      spaceId={space.id}
      slug={space.slug}
      sequence={view.sequence}
      flow={view.flow}
      status={view.status}
      people={view.people}
      stats={view.stats}
      from={view.sequence.fromName ?? brand}
      brand={brand}
      readOnly={readOnly}
    />
  )
}
