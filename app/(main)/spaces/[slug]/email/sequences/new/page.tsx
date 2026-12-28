import { notFound, redirect } from 'next/navigation'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { NewSequenceScreen } from '@/components/frequency/email/sequences'

// A NEW SEQUENCE (EMAIL-194, canvas D6 "New and empty"): pick the moment that starts it, then Draft it.

export const metadata = { title: 'New sequence' }

export default async function EmailAppNewSequencePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  if (app.readOnly) redirect(`/spaces/${app.space.slug}/email/sequences`)
  return <NewSequenceScreen spaceId={app.space.id} slug={app.space.slug} />
}
