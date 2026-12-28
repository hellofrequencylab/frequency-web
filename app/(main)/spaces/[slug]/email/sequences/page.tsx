import { notFound, redirect } from 'next/navigation'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { loadSequenceList } from '@/lib/spaces/email-sequences'
import { SequencesScreen } from '@/components/frequency/email/sequences'
import { EmailLoadFailed } from '@/components/frequency/email/home'

// SEQUENCES (EMAIL-194, canvas D6 / P7). The Space's sequences, from the same reads the Automation page uses. A
// Space without the automation function sees the same lock as before (its old page explains the plan).

export const metadata = { title: 'Sequences' }

export default async function EmailAppSequencesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const rows = await loadSequenceList(app.space.id)
  if (!rows) return <EmailLoadFailed title="Sequences" what="your sequences" />
  return <SequencesScreen slug={app.space.slug} rows={rows} readOnly={app.readOnly} />
}
