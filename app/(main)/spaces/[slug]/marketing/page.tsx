import { notFound, redirect } from 'next/navigation'
import { FocusTemplate } from '@/components/templates'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess, getSpaceCapabilities, spaceHasEntitlement } from '@/lib/spaces/entitlements'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { spaceEmailColors } from '@/lib/spaces/email-colors'
import { listSpaceEmailDrafts } from '@/lib/spaces/email-drafts'
import { FeatureLockedNotice } from '@/components/spaces/feature-locked-notice'
import { StaffPreviewBanner } from '@/components/spaces/staff-preview-banner'
import { SpaceEmailWorkspace } from '@/components/spaces/marketing/space-email-workspace'
import { SpaceEmailTabs } from '@/components/spaces/email/space-email-tabs'
import { envFlag } from '@/lib/env/string'
import { designerVersion } from '@/lib/email-studio/designer-flag'
import { consoleBack } from '@/lib/spaces/console-back'
import { emailAppTakesOver } from '@/lib/spaces/email-app'
import { appAddressForOldEmail } from '@/lib/spaces/email-app-core'

// SPACE MARKETING (Email in the Business CRM, P1 · deliverable 2). The full on-canvas email editor embedded in
// the business-space CRM. A wide, no-right-rail workspace (registered in page-chrome.ts) that resolves the
// Space, gates RENDER on canManage || staffViewing (404s otherwise so a non-editor cannot tell it exists), and
// mounts the SHARED Email Studio workspace wired to this Space's own drafts and seeded from the Space brand
// palette (spaceEmailColors). WRITE actions stay gated on canEditProfile server-side, so a staff janitor
// previewing reads it but can never mutate.
//
// GATING mirrors the plain-text Email surface exactly: email is PLAN-gated (spaceFunctionAccessLive), so a free
// Space sees the upgrade nudge, and only a paying Business / Non Profit reaches the editor.

export const metadata = {
  title: 'Email',
}

export default async function SpaceMarketingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams?: Promise<{ open?: string | string[] }>
}) {
  const { slug } = await params
  // EMAIL-199: with the Email app on, a designed draft opens in the one writer and the list is the app's Emails.
  if (await emailAppTakesOver(slug)) redirect(appAddressForOldEmail(slug, 'marketing', { open: (await searchParams)?.open }))
  // EMAIL-174: the Emails list opens a designed draft here by id (?open=), not the newest one.
  const openRaw = (await searchParams)?.open
  const openId = typeof openRaw === 'string' && /^[0-9a-f-]{36}$/i.test(openRaw) ? openRaw : undefined
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()

  const { canManage, staffViewing } = await resolveSpaceManageAccess(
    space,
    viewerProfileId,
    caller?.webRole,
  )
  if (!canManage && !staffViewing) notFound()

  const brandName = space.brandName ?? space.name

  // PLAN + role gate (ADR-370), identical to the Email surface. A locked Space (email plan/role-gated for a
  // non-staff viewer) reads the plain FeatureLockedNotice in the narrow framing; a staff janitor keeps the
  // read-only preview.
  const caps = await getSpaceCapabilities(space, viewerProfileId)
  const featureLocked =
    !staffViewing && !(await spaceFunctionAccessLive(space, 'email', caps.role, space.plan))

  if (featureLocked) {
    return (
      <FocusTemplate back={consoleBack(slug, 'marketing')} eyebrow={brandName} title="Email" description="Branded emails for this space.">
        <FeatureLockedNotice
          brandName={brandName}
          slug={space.slug}
          type={space.type}
          label="Email design"
          reason={spaceHasEntitlement(space, 'email') ? 'role' : 'plan'}
          canManageMembers={caps.canManageMembers}
          featureKey="space_email"
          currentPlan={space.plan}
        />
      </FocusTemplate>
    )
  }

  // The editor renders for an authorized viewer. The initial draft list + the brand palette are resolved
  // server-side; the client workspace binds the space-scoped actions and mounts the shared canvas editor.
  const [colors, initialCampaigns] = await Promise.all([
    Promise.resolve(spaceEmailColors(space)),
    listSpaceEmailDrafts(space.id),
  ])

  // EMAIL-183: screen D3 has no page title over an opened draft; the designer's own header (back, subject, status)
  // is the top of the page and carries the h1.
  const designerOwnsHeader = Boolean(openId) && designerVersion() === 'v3' && envFlag('EMAIL_HOME_V2_ENABLED')

  return (
    <FocusTemplate
      back={consoleBack(slug, 'marketing')}
      eyebrow={brandName}
      title={designerOwnsHeader ? undefined : 'Email'}
      description={designerVersion() ? undefined : 'Design a branded email on the canvas, block by block. It starts in your space colors.'}
      width="full"
    >
      {/* EMAIL-182: a draft opened from the Emails list lights Emails; the bare designer page stays under Settings. */}
      {openId && envFlag('EMAIL_HOME_V2_ENABLED') ? (
        <SpaceEmailTabs slug={space.slug} view="emails" />
      ) : (
        <SpaceEmailTabs slug={space.slug} view={envFlag('EMAIL_HOME_V2_ENABLED') ? 'settings' : undefined} />
      )}
      {staffViewing && <StaffPreviewBanner spaceName={brandName} />}
      <SpaceEmailWorkspace
        spaceId={space.id}
        initialCampaigns={initialCampaigns}
        colors={colors}
        initialId={openId}
        backHref={envFlag('EMAIL_HOME_V2_ENABLED') ? `/spaces/${space.slug}/settings/email?view=emails` : undefined}
        vera={!staffViewing && envFlag('EMAIL_DESIGNER_VERA_ENABLED') && envFlag('EMAIL_VERA_COMPOSE_ENABLED')}
      />
    </FocusTemplate>
  )
}
