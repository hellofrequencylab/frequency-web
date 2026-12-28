import { notFound, redirect } from 'next/navigation'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { loadEmailResult } from '@/lib/spaces/email-result'
import { EmailResultScreen } from '@/components/frequency/email/results'
import { EmailLoadFailed } from '@/components/frequency/email/home'

// ONE EMAIL'S RESULTS (EMAIL-197, canvas D8 "Results of one email" / P8). A draft or a scheduled email has no results
// yet, so it opens in the writer instead.

export const metadata = { title: 'Results' }

export default async function EmailAppResultPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const { space, readOnly } = app
  const view = await loadEmailResult(space.id, id, !readOnly, space.timeZone ?? null).catch(() => undefined)
  if (view === undefined) return <EmailLoadFailed title="Results" what="this email's results" />
  if (view === null) redirect(`/spaces/${space.slug}/email/emails`)
  return <EmailResultScreen spaceId={space.id} slug={space.slug} view={view} readOnly={readOnly} />
}
