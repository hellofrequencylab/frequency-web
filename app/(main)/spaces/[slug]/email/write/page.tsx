import { notFound, redirect } from 'next/navigation'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { asEmailStart } from '@/lib/spaces/email-starts'
import { emailTabHref } from '@/lib/spaces/email-app-core'
import { EmailEditorStart } from '@/components/frequency/email/editor-states'

// A NEW EMAIL (EMAIL-192). The page draws "Opening an email" and the browser makes the draft, so a link that is
// only prefetched never makes one. A start from Home (?start=event) fills the first words.

export const metadata = { title: 'New email' }

export default async function EmailWriteNewPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams?: Promise<{ start?: string | string[] }> }) {
  const { slug } = await params
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  if (app.readOnly) redirect(emailTabHref(app.space.slug, 'emails'))
  const start = asEmailStart((await searchParams)?.start)
  return <EmailEditorStart spaceId={app.space.id} slug={app.space.slug} start={start} />
}
