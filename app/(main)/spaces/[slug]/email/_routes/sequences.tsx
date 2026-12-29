import { notFound, redirect } from 'next/navigation'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { loadSequenceList, loadSequenceView } from '@/lib/spaces/email-sequences'
import { NewSequenceScreen, SequencesScreen } from '@/components/frequency/email/sequences'
import { SequenceScreen } from '@/components/frequency/email/sequence'
import { NurtureScreen } from '@/components/frequency/email/nurture'
import { loadNurtureRows, loadNurtureView } from '@/lib/spaces/email-nurture'
import { nurtureIdOf } from '@/lib/spaces/email-nurture-core'
import { EmailLoadFailed } from '@/components/frequency/email/home'

// SEQUENCES' THREE SCREENS (EMAIL-194, canvas D6 / P7), drawn by the Email app's one path route ([...path]/page.tsx).

/** SEQUENCES (/email/sequences). The Space's sequences, from the same reads the Automation page uses. A Space
 *  without the automation function sees the same lock as before (its old page explains the plan). */
export async function EmailSequencesList({ slug }: { slug: string }) {
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const [rows, series] = await Promise.all([loadSequenceList(app.space.id), loadNurtureRows(app.space.id)])
  if (!rows) return <EmailLoadFailed title="Sequences" what="your sequences" />
  // EMAIL-203: on the root Space, Frequency's subscriber series sit beside its own sequences.
  return <SequencesScreen slug={app.space.slug} rows={[...rows, ...series]} readOnly={app.readOnly} />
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
  const series = nurtureIdOf(id)
  if (series) return <EmailNurtureOne slug={slug} id={series} />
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

/** ONE FREQUENCY SUBSCRIBER SERIES (/email/sequences/nurture-<id>, EMAIL-203). The root Space only, for someone who may
 *  edit Frequency's series; anyone else goes back to the list. */
async function EmailNurtureOne({ slug, id }: { slug: string; id: string }) {
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const view = await loadNurtureView(app.space.id, id)
  if (!view) redirect(`/spaces/${app.space.slug}/email/sequences`)
  return <NurtureScreen key={view.id} slug={app.space.slug} view={view} readOnly={app.readOnly} />
}
