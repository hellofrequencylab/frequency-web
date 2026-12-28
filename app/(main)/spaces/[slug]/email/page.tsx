import { notFound, redirect } from 'next/navigation'
import { envFlag } from '@/lib/env/string'
import { emailHomeFor, emailNow, resolveEmailApp } from '@/lib/spaces/email-app'
import { loadEmailMoments } from '@/lib/spaces/email-moments'
import { loadEmailResults } from '@/lib/spaces/email-results'
import { isSpaceEmailEnabled } from '@/lib/spaces/email-toggle'
import { EmailHomeError, EmailHomeScreen, type HomeLast30 } from '@/components/frequency/email/home'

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

  if (!data) {
    return (
      <>
        <main className="main em-donly"><header className="head"><div className="v em-hv"><h1 className="h1">Email</h1></div></header><EmailHomeError /></main>
        <main className="main em-ponly"><div className="em-pbody"><EmailHomeError phone /></div></main>
      </>
    )
  }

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
      />
  )
}
