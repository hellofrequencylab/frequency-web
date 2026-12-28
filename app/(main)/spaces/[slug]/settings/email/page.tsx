import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { getCallerProfile, isPlatformStaff } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess, getSpaceCapabilities, spaceHasEntitlement } from '@/lib/spaces/entitlements'
import { asSpacePlan, SPACE_EMAIL_CUSTOM_IDENTITY_KEY } from '@/lib/pricing/plans'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { Suspense } from 'react'
import { EmailBody, spaceInboxCard } from './email-body'
import { spaceInboxAddressesEnabled } from '@/lib/comms/space-inbox-address'
import { AnalyticsPanel } from '@/components/spaces/email/analytics-panel'
import { SuppressionList } from '@/components/spaces/email/suppression-list'
import { RecentSends } from '@/components/spaces/email/recent-sends'
import { SpaceEmailTabs } from '@/components/spaces/email/space-email-tabs'
import { consoleBack } from '@/lib/spaces/console-back'
import { envFlag } from '@/lib/env/string'
import { buttonClasses } from '@/components/ui/button'
import { emailHomeView, asEmailStart } from '@/lib/spaces/email-starts'
import { loadEmailHome } from '@/lib/spaces/email-home'
import { EmailHome } from '@/components/spaces/email/email-home'
import { isSpaceEmailEnabled } from '@/lib/spaces/email-toggle'
import { EmailEnableCard } from '@/components/spaces/email/email-enable-card'
import { loadEmailList } from '@/lib/spaces/email-list'
import { EmailsList } from '@/components/spaces/email/emails-list'
import { EmailMoments } from '@/components/spaces/email/email-moments'
import { loadEmailMoments } from '@/lib/spaces/email-moments'
import { loadEmailResults } from '@/lib/spaces/email-results'
import { EmailResults } from '@/components/spaces/email/email-results'
import { loadEmailAudiences } from '@/lib/spaces/email-audiences'
import { EmailAudiences } from '@/components/spaces/email/email-audiences'
import { loadEmailSettings } from '@/lib/spaces/email-settings'
import { EmailSettings } from '@/components/spaces/email/email-settings'
import { spaceEmailColors } from '@/lib/spaces/email-colors'
import { loadOutreachInboxPanel } from '@/lib/comms/outreach-mailboxes'
import { CREATOR_CALL_SPACE_SLUG } from '@/lib/events/creator-call'
import { isJanitor } from '@/lib/core/roles'
import { emailAppTakesOver } from '@/lib/spaces/email-app'
import { appAddressForOldEmail } from '@/lib/spaces/email-app-core'

// OWNER EMAIL SURFACE (ENTITY-SPACES-BUILD §C Phase 3, "campaign authoring"). A centered, no-rail Focus
// surface (registered 'none' for /spaces/<slug>/settings/email in page-chrome.ts, alongside the other
// owner sub-surfaces). It resolves the Space, gates RENDER on canManage || staffViewing (404s otherwise so
// a non-editor / non-staff viewer cannot tell the surface exists), then wraps the chrome-free <EmailBody>
// in the FocusTemplate. The same body ALSO renders inline in the Space profile as the Email `?panel=`
// workspace (Stage D2). The FeatureLockedNotice vs full composer branch (and every read) lives inside
// EmailBody; this page only picks the matching template chrome (a locked Space keeps the plain, non-wide
// framing) so the standalone render is byte-identical.
//
// STAFF PREVIEW (a janitor viewing a Space they don't manage): the composer / enable card render read-only.
// Every WRITE action stays gated on canEditProfile server-side. SENDING is wired to the backbone seam
// (sendSpaceCampaign / the kill-switch in @/lib/spaces/email).

export const metadata = {
  title: 'Email',
}

export default async function SpaceEmailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams?: Promise<{ edit?: string | string[]; to?: string | string[]; new?: string | string[]; start?: string | string[]; view?: string | string[]; aud?: string | string[] }>
}) {
  const { slug } = await params
  const sp = await searchParams
  // EMAIL-199: with the Email app on, every view of this page has a new home there (no old screen stays reachable).
  if (await emailAppTakesOver(slug)) redirect(appAddressForOldEmail(slug, 'email', sp ?? {}))
  const edit = sp?.edit
  // EMAIL THESE PEOPLE (EMAIL-146): `?to=<list key>` opens a new campaign with that list picked.
  const to = typeof sp?.to === 'string' ? sp.to : undefined
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  // Resolve the Space, failing closed on a missing / not-visible Space (no existence leak).
  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()

  // Gate RENDER on canManage (owner / admin / editor) OR staffViewing (a janitor previewing). 404
  // (not 403) for everyone else. The WRITE actions stay gated on canEditProfile, so staff viewing is
  // read-only end to end.
  const { canManage, staffViewing } = await resolveSpaceManageAccess(
    space,
    viewerProfileId,
    caller?.webRole,
  )
  if (!canManage && !staffViewing) notFound()

  const brandName = space.brandName ?? space.name

  // Pick the FocusTemplate chrome to match EmailBody's own branch (kept identical to before): a
  // feature-locked Space (email plan/role-gated for a non-staff viewer) reads with the plain framing +
  // short description; otherwise the wide composer framing. EmailBody re-derives this same condition
  // (spaceFunctionAccessLive, LIVE gate ADR-370) to render the matching body, so the two never diverge.
  const caps = await getSpaceCapabilities(space, viewerProfileId)
  const featureLocked =
    !staffViewing && !(await spaceFunctionAccessLive(space, 'email', caps.role, space.plan))

  if (featureLocked) {
    return (
      <ConsoleFocusTemplate back={consoleBack(slug, 'marketing')} eyebrow={brandName} title="Email" description="Campaigns for this space.">
        <EmailBody slug={slug} />
      </ConsoleFocusTemplate>
    )
  }

  // EMAIL HOME (EMAIL-150, plan 3.1): behind its switch, a bare visit opens Home; any link that names an
  // email, a list, a start or the full list opens the writer below exactly as before.
  const view = emailHomeView(envFlag('EMAIL_HOME_V2_ENABLED'), sp ?? {})
  const homeOn = view !== 'write' || envFlag('EMAIL_HOME_V2_ENABLED')
  // THE ONE EMAILS LIST (EMAIL-151, plan 3.3): `?view=emails` behind the same switch.
  if (view === 'emails') {
    const rows = await loadEmailList(space.id, space.slug, caps.canEditProfile && !staffViewing)
    return (
      <ConsoleFocusTemplate back={consoleBack(slug, 'marketing')} eyebrow={brandName} title="Emails" width="wide">
        <SpaceEmailTabs slug={slug} view="emails" />
        <EmailsList spaceId={space.id} slug={slug} rows={rows} readOnly={staffViewing || !caps.canEditProfile} veraOn={envFlag('EMAIL_VERA_COMPOSE_ENABLED')} />
      </ConsoleFocusTemplate>
    )
  }
  // EMAIL RESULTS (EMAIL-153, plan 3.5): `?view=results` behind the same switch. Read only.
  if (view === 'results') {
    const rows = await loadEmailResults(space.id, space.slug, caps.canEditProfile && !staffViewing)
    return (
      <ConsoleFocusTemplate back={consoleBack(slug, 'marketing')} eyebrow={brandName} title="Results" description="What your emails led to." width="wide">
        <SpaceEmailTabs slug={slug} view="results" />
        <EmailResults rows={rows} />
        {/* EMAIL-172: delivery numbers and recent sends moved here from the writer page. */}
        {/* EMAIL-178 (D8h): Results lead with what emails brought; delivery sits folded below. */}
        <details className="group mt-8 rounded-card border border-border bg-surface">
          <summary className="cursor-pointer px-4 py-3 text-body-sm font-semibold text-text">Delivery details</summary>
          <div className="space-y-6 border-t border-border p-4">
            <Suspense fallback={null}><AnalyticsPanel spaceId={space.id} /></Suspense>
            <Suspense fallback={null}><RecentSends spaceId={space.id} limit={10} /></Suspense>
          </div>
        </details>
      </ConsoleFocusTemplate>
    )
  }
  // EMAIL AUDIENCES (EMAIL-154, plan 3.4): `?view=audiences&aud=<key>` behind the same switch. Read only.
  if (view === 'audiences') {
    const audiences = await loadEmailAudiences(space.id, sp?.aud)
    return (
      <ConsoleFocusTemplate back={consoleBack(slug, 'marketing')} eyebrow={brandName} title="Audiences" description="Who you can email, and how many get it today." width="wide">
        <SpaceEmailTabs slug={slug} view="audiences" />
        <EmailAudiences
          slug={slug}
          view={audiences}
          readOnly={staffViewing || !caps.canEditProfile}
          editor={envFlag('EMAIL_AUDIENCE_EDITOR_ENABLED') ? { spaceId: space.id } : undefined}
        />
      </ConsoleFocusTemplate>
    )
  }
  // EMAIL SETTINGS (EMAIL-155, plan 3.6): `?view=settings` behind the same switch. Look, sender, safety and
  // the Space's email switch. The sender setup stays the owner's, exactly as on the writer.
  if (view === 'settings') {
    const settings = await loadEmailSettings(space.id)
    // EMAIL-180 (D9): the outreach inboxes card, staff on the root Space only (the Automation page's gate).
    const showInboxes = space.slug === CREATOR_CALL_SPACE_SLUG && space.type === 'root' && (await isPlatformStaff())
    const inboxes = showInboxes ? await loadOutreachInboxPanel().catch(() => null) : null
    const isOwner = !staffViewing && space.ownerProfileId === viewerProfileId
    const paidPlan = asSpacePlan(space.plan) !== 'free'
    return (
      <ConsoleFocusTemplate back={consoleBack(slug, 'marketing')} eyebrow={brandName} title="Email settings" width="wide">
        <SpaceEmailTabs slug={slug} view="settings" />
        <EmailSettings
          slug={slug}
          spaceId={space.id}
          settings={settings}
          sender={isOwner ? { domain: space.domain, paidPlan, paid: paidPlan && spaceHasEntitlement(space, SPACE_EMAIL_CUSTOM_IDENTITY_KEY) } : null}
          readOnly={staffViewing || !caps.canEditProfile}
          colors={spaceEmailColors(space)}
          inboxes={inboxes ? { list: inboxes, canResume: isJanitor(caller?.webRole) } : null}
        />
        {/* EMAIL-172: the Space address and the opted-out list moved here from the writer page. */}
        <div className="mt-8 space-y-6">
          {isOwner && spaceInboxAddressesEnabled() ? await spaceInboxCard(space.id, space.slug) : null}
          <Suspense fallback={null}><SuppressionList spaceId={space.id} /></Suspense>
        </div>
      </ConsoleFocusTemplate>
    )
  }
  if (view === 'home') {
    const [home, emailOn, moments] = await Promise.all([
      loadEmailHome(space.id),
      isSpaceEmailEnabled(space.id),
      loadEmailMoments(space.id, space.preferences),
    ])
    return (
      <ConsoleFocusTemplate
        back={consoleBack(slug, 'marketing')}
        eyebrow={brandName}
        title="Email"
        width="wide"
        // EMAIL-177 (D1): New email sits in the page header, not as a second heading inside Home.
        actions={staffViewing || !caps.canEditProfile || home.firstVisit ? undefined : <Link href={`/spaces/${slug}/settings/email?new=1`} className={buttonClasses('primary', 'md')}>New email</Link>}
      >
        <SpaceEmailTabs slug={slug} view="home" />
        {!emailOn && <EmailEnableCard spaceId={space.id} slug={space.slug} readOnly={staffViewing} />}
        <EmailHome
          spaceId={space.id}
          vera={envFlag('EMAIL_VERA_COMPOSE_ENABLED')}
          voice={envFlag('EMAIL_VOICE_DRAFT_ENABLED')}
          slug={slug}
          home={home}
          timeZone={space.timeZone ?? null}
          readOnly={staffViewing || !caps.canEditProfile}
          moments={
            moments ? (
              <EmailMoments spaceId={space.id} slug={slug} moments={moments} vera={envFlag('EMAIL_VERA_COMPOSE_ENABLED')} readOnly={staffViewing || !caps.canEditProfile} />
            ) : undefined
          }
        />
      </ConsoleFocusTemplate>
    )
  }
  const start = asEmailStart(sp?.start)

  return (
    <ConsoleFocusTemplate
      back={consoleBack(slug, 'marketing')}
      eyebrow={brandName}
      title="Email"
      description="Write a campaign, pick who gets it from your own contacts, and send or schedule it."
      width="wide"
    >
      <SpaceEmailTabs slug={slug} view={homeOn ? 'write' : undefined} />
      <EmailBody slug={slug} editId={typeof edit === 'string' ? edit : undefined} to={to} start={start ?? undefined} />
    </ConsoleFocusTemplate>
  )
}
