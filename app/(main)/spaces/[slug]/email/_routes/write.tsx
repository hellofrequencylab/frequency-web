import { notFound, redirect } from 'next/navigation'
import { envFlag } from '@/lib/env/string'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { asEmailStart } from '@/lib/spaces/email-starts'
import { loadEmailForEditor, loadStepForEditor } from '@/lib/spaces/email-editor'
import { loadNurtureStepForEditor } from '@/lib/spaces/email-nurture'
import { nurtureIdOf } from '@/lib/spaces/email-nurture-core'
import { audienceWords } from '@/lib/spaces/email-editor-core'
import { emailSequenceHref, emailTabHref } from '@/lib/spaces/email-app-core'
import { emailEditorPaint, spaceEmailBrand } from '@/lib/spaces/email-colors'
import { countSpaceAudience } from '@/lib/spaces/campaigns-actions'
import { isPlatformSpace, loadPlatformReview } from '@/lib/spaces/platform-email'
import { EmailEditorScreen } from '@/components/frequency/email/editor'
import { EmailEditorFailed, EmailEditorStart } from '@/components/frequency/email/editor-states'

// THE WRITER'S TWO SCREENS (EMAIL-192, canvas D3 / D4 / P3 / P4 / P5), drawn by the Email app's one path route
// ([...path]/page.tsx) so the app costs the deploy one function, not one per screen (check:build-budget).

/** A NEW EMAIL (/email/write). The page draws "Opening an email" and the browser makes the draft, so a link that
 *  is only prefetched never makes one. A start from Home (?start=event) fills the first words. */
export async function EmailWriteNew({ slug, start, to }: { slug: string; start?: string | string[]; to?: string | string[] }) {
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  if (app.readOnly) redirect(emailTabHref(app.space.slug, 'emails'))
  // "Email these people" (?to=<list>) picks the list, which the server checks is one of this Space's.
  const list = typeof to === 'string' && to.length <= 160 ? to : null
  return <EmailEditorStart spaceId={app.space.id} slug={app.space.slug} start={asEmailStart(start)} to={list} />
}

/** WRITE ONE EMAIL (/email/write/<id>). The editor opens a draft or a failed email; one that has gone out or is
 *  scheduled opens the Emails list instead. A read that fails draws "We could not load this email". */
export async function EmailWriteOne({ slug, id }: { slug: string; id: string }) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const { space, readOnly } = app
  const email = await loadEmailForEditor(space.id, id).catch(() => null)
  if (!email) return <EmailEditorFailed backHref={emailTabHref(space.slug, 'emails')} />
  if (!email.editable && !readOnly) redirect(emailTabHref(space.slug, 'emails'))
  // EMAIL-232: Frequency's own emails go to a platform list (EMAIL-200), so To names that list and its reach, the
  // same words and number Review shows, never the root Space's own contacts.
  const platform = await isPlatformSpace(space.id)
  const root = platform && !readOnly ? await loadPlatformReview(space.id, email.id).catch(() => null) : null
  const count = readOnly ? null : root ? root.summary.eligible : await countSpaceAudience(space.id, email.filter).catch(() => null)
  const toLabel = root ? root.label : audienceWords(email.filter)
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
      brand={{ name: space.brandName ?? space.name, logo: brand.logoUrl ?? null, address: brand.address ?? null, paint: emailEditorPaint(brand) }}
      audience={{ label: toLabel, count: typeof count === 'number' ? count : null }}
      backHref={emailTabHref(space.slug, 'emails')}
      veraOn={envFlag('EMAIL_VERA_COMPOSE_ENABLED') && envFlag('EMAIL_DESIGNER_VERA_ENABLED')}
    />
  )
}

/** ONE SEQUENCE EMAIL IN THE WRITER (EMAIL-202, canvas D6 "Open in the editor"). The same editor, on a step: it goes to
 *  the people in the sequence when they reach it, so To says so and there is no Review and send. A step that is not
 *  this sequence's, or a check step, goes back to the sequence. */
export async function EmailStepWrite({ slug, sequenceId, stepId }: { slug: string; sequenceId: string; stepId: string }) {
  const series = nurtureIdOf(sequenceId)
  if (series) return <EmailNurtureStepWrite slug={slug} appId={sequenceId} seriesId={series} stepId={stepId} />
  if (!/^[0-9a-f-]{36}$/i.test(sequenceId) || !/^[0-9a-f-]{36}$/i.test(stepId)) notFound()
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const { space, readOnly } = app
  const back = emailSequenceHref(space.slug, sequenceId)
  const step = await loadStepForEditor(space.id, sequenceId, stepId).catch(() => null)
  if (!step) redirect(back)
  const brand = spaceEmailBrand(space)
  return (
    <EmailEditorScreen
      key={step.id}
      spaceId={space.id}
      slug={space.slug}
      id={step.id}
      step
      subject={step.subject}
      preheader={step.preheader}
      look="theme"
      blocks={step.blocks}
      bench={step.bench}
      readOnly={readOnly}
      brand={{ name: space.brandName ?? space.name, logo: brand.logoUrl ?? null, address: brand.address ?? null, paint: emailEditorPaint(brand) }}
      audience={{ label: 'People in this sequence', count: null }}
      backHref={back}
      veraOn={envFlag('EMAIL_VERA_COMPOSE_ENABLED') && envFlag('EMAIL_DESIGNER_VERA_ENABLED')}
    />
  )
}

/** ONE FREQUENCY SUBSCRIBER SERIES EMAIL IN THE WRITER (EMAIL-203). The same editor as a Space sequence email, saved
 *  through the nurture actions, with no preview line (those emails have none). */
async function EmailNurtureStepWrite({ slug, appId, seriesId, stepId }: { slug: string; appId: string; seriesId: string; stepId: string }) {
  if (!/^[0-9a-f-]{36}$/i.test(stepId)) notFound()
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const { space, readOnly } = app
  const back = emailSequenceHref(space.slug, appId)
  const step = await loadNurtureStepForEditor(space.id, seriesId, stepId).catch(() => null)
  if (!step) redirect(back)
  return (
    <EmailEditorScreen
      key={step.id}
      spaceId={space.id}
      slug={space.slug}
      id={step.id}
      step="nurture"
      subject={step.subject}
      preheader=""
      look="theme"
      blocks={step.blocks}
      bench={step.bench}
      readOnly={readOnly}
      brand={{ name: 'Frequency', logo: null, address: null }}
      audience={{ label: 'People in this series', count: null }}
      backHref={back}
      veraOn={envFlag('EMAIL_VERA_COMPOSE_ENABLED') && envFlag('EMAIL_DESIGNER_VERA_ENABLED')}
    />
  )
}
