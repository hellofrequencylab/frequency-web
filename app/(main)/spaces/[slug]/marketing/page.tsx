import { notFound, redirect } from 'next/navigation'
import { FocusTemplate } from '@/components/templates'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess, getSpaceCapabilities, spaceHasEntitlement } from '@/lib/spaces/entitlements'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { FeatureLockedNotice } from '@/components/spaces/feature-locked-notice'
import { consoleBack } from '@/lib/spaces/console-back'
import { emailAppTakesOver } from '@/lib/spaces/email-app'
import { appAddressForOldEmail } from '@/lib/spaces/email-app-core'

// THE OLD SPACE MARKETING (designer) PAGE (EMAIL-211). Email is the Email app at /spaces/<slug>/email, so every visit
// here opens its new place there (appAddressForOldEmail keeps ?open=<draft> links working). The one thing left is
// the lock: a Space whose plan or role keeps email shut reads the FeatureLockedNotice. Render gated on canManage or
// a staff preview (404 otherwise, so the page does not leak that a Space exists).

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

  // Not locked: the Email app is the one place for email (EMAIL-211).
  redirect(appAddressForOldEmail(slug, 'marketing', { open: (await searchParams)?.open }))
}
