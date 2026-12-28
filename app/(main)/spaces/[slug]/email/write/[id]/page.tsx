import { notFound, redirect } from 'next/navigation'
import { envFlag } from '@/lib/env/string'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { loadEmailForEditor } from '@/lib/spaces/email-editor'
import { audienceWords } from '@/lib/spaces/email-editor-core'
import { emailReviewHref, emailTabHref } from '@/lib/spaces/email-app-core'
import { spaceEmailBrand } from '@/lib/spaces/email-colors'
import { countSpaceAudience } from '@/lib/spaces/campaigns-actions'
import { EmailEditorScreen } from '@/components/frequency/email/editor'
import { EmailEditorFailed } from '@/components/frequency/email/editor-states'

// WRITE ONE EMAIL (EMAIL-192, canvas D3 / D4 / P3 / P4 / P5). The editor opens a draft or a failed email; one that
// has gone out or is scheduled opens its results in the Emails list instead. A read that fails draws "We could not
// load this email" (D3 / P3 "This email will not open").

export const metadata = { title: 'Write an email' }

export default async function EmailWritePage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const { space, readOnly } = app
  const email = await loadEmailForEditor(space.id, id).catch(() => null)
  if (!email) return <EmailEditorFailed backHref={emailTabHref(space.slug, 'emails')} />
  if (!email.editable && !readOnly) redirect(emailTabHref(space.slug, 'emails'))
  const count = readOnly ? null : await countSpaceAudience(space.id, email.filter).catch(() => null)
  const brand = spaceEmailBrand(space)
  return (
    <EmailEditorScreen
      key={email.id}
      spaceId={space.id}
      slug={space.slug}
      id={email.id}
      subject={email.subject}
      preheader={email.preheader}
      look={email.look}
      blocks={email.blocks}
      bench={email.bench}
      readOnly={readOnly || !email.editable}
      brand={{ name: space.brandName ?? space.name, logo: brand.logoUrl ?? null, address: brand.address ?? null }}
      audience={{ label: audienceWords(email.filter), count: typeof count === 'number' ? count : null }}
      reviewHref={emailReviewHref(space.slug, email.id)}
      backHref={emailTabHref(space.slug, 'emails')}
      veraOn={envFlag('EMAIL_VERA_COMPOSE_ENABLED') && envFlag('EMAIL_DESIGNER_VERA_ENABLED')}
    />
  )
}
