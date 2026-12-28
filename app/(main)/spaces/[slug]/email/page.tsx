import { notFound, redirect } from 'next/navigation'
import { envFlag } from '@/lib/env/string'
import { EmailVoice } from '@/components/frequency/email/vera-voice'
import { EmailSendMeter } from '@/components/frequency/email/meter'
import { emailHomeFor, emailNow, resolveEmailApp } from '@/lib/spaces/email-app'
import { loadEmailMoments } from '@/lib/spaces/email-moments'
import { loadEmailResults } from '@/lib/spaces/email-results'
import { isSpaceEmailEnabled } from '@/lib/spaces/email-toggle'
import { EmailHomeScreen, EmailLoadFailed, type HomeLast30 } from '@/components/frequency/email/home'

// EMAIL HOME (EMAIL-190, canvas D1 / P1). The reads are the ones the old Home used (loadEmailHome, Moments,
// Results); a read that fails draws the canvas's "Could not load" state, never a broken page.

const DAY = 86_400_000

export default async function EmailAppHomePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  // A plan or role that keeps email shut shows its notice on the old page, which already words it.
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const { space, readOnly } = app
  const nowMs = emailNow()

  let data: Awaited<ReturnType<typeof read>> | null = null
  async function read() {
    const [home, moments, results, emailOn] = await Promise.all([
      emailHomeFor(space.id),
      loadEmailMoments(space.id, space.preferences).catch(() => null),
      loadEmailResults(space.id, space.slug, !readOnly).catch(() => null),
      isSpaceEmailEnabled(space.id).catch(() => true),
    ])
    return { home, moments, results, emailOn }
  }
  try {
    data = await read()
  } catch {
    data = null
  }

  if (!data) return <EmailLoadFailed title="Email" what="your email home" />

  const recent = (data.results ?? []).filter((r) => r.sentAt && nowMs - Date.parse(r.sentAt) <= 30 * DAY)
  const last30: HomeLast30 | null = recent.length
    ? {
        signedUp: recent.reduce((n, r) => n + r.brought, 0),
        clicked: recent.reduce((n, r) => n + (r.clicked ?? 0), 0),
        replied: recent.some((r) => r.replied !== null) ? recent.reduce((n, r) => n + (r.replied ?? 0), 0) : null,
        sent: recent.length,
      }
    : null

  return (
    // EMAIL-205: Hold to speak in Tell Vera, behind its switch (moved here from the retired Email page).
    <EmailVoice on={envFlag('EMAIL_VOICE_DRAFT_ENABLED')}>
      <EmailHomeScreen
        spaceId={space.id}
        slug={space.slug}
        spaces={app.spaces}
        home={data.home}
        last30={last30}
        moments={data.moments}
        vera={envFlag('EMAIL_VERA_COMPOSE_ENABLED')}
        readOnly={readOnly}
        timeZone={space.timeZone ?? null}
        nowMs={nowMs}
        emailOff={!data.emailOn}
        meter={readOnly ? null : <EmailSendMeter spaceId={space.id} slug={space.slug} plan={space.plan} />}
      />
    </EmailVoice>
  )
}
