import { notFound, redirect } from 'next/navigation'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { loadSequenceView } from '@/lib/spaces/email-sequences'
import { SequenceScreen } from '@/components/frequency/email/sequence'

// ONE SEQUENCE (EMAIL-194, canvas D6 / P7): what starts it, each wait and email with its results, the RSVP check,
// the stop rules, and the picked email beside it. Not this Space's, or unreadable: back to the list.

export const metadata = { title: 'Sequence' }

export default async function EmailAppSequencePage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params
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
