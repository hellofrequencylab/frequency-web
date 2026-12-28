import { redirect } from 'next/navigation'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess, getSpaceCapabilities, spaceHasEntitlement } from '@/lib/spaces/entitlements'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { emailAppTakesOver } from '@/lib/spaces/email-app'
import { emailTabHref } from '@/lib/spaces/email-app-core'
import { FeatureLockedNotice } from '@/components/spaces/feature-locked-notice'
import { EmailIdentitySetup } from '@/components/spaces/email/email-identity-setup'
import { SpaceInboxAddressCard } from '@/components/spaces/email/space-inbox-address-setup'
import { readSpaceInboxAddress, spaceInboxAddressesEnabled, spaceInboxRoot } from '@/lib/comms/space-inbox-address'
import { spaceInboxAddress, spaceInboxDomain } from '@/lib/comms/space-inbox-address-core'
import { asSpacePlan, SPACE_EMAIL_CUSTOM_IDENTITY_KEY } from '@/lib/pricing/plans'

// THE OLD EMAIL BODY, NOW ONLY THE LOCK (EMAIL-207). Email is the Email app (/spaces/<slug>/email); every mount of
// this body (the old /settings/email page, the Space profile's ?panel=email) opens the app's Home. What is left is
// the one thing the app sends back here: a Space whose plan or role keeps email shut reads the FeatureLockedNotice,
// with the owner's address and own-domain setup above it, exactly as before. Self-gated: null for anyone who may not
// manage the Space (the standalone page adds its own 404).
//
// VOICE (CONTENT-VOICE §10): plain labels, no narrated feelings, no em/en dashes.

export async function EmailBody({ slug }: { slug: string }) {
  // EMAIL-204: the Email app is the only email screen. Every mount of this body (the old page, the Space profile's
  // Email panel, the Manage Marketing fallback) opens the app; only a plan-locked Space still reads the notice below.
  if (await emailAppTakesOver(slug)) redirect(emailTabHref(slug, 'home'))
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  // Resolve the Space, failing closed on a missing / not-visible Space (no existence leak).
  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) return null

  // SELF-GATE on canManage (owner / admin / editor) OR staffViewing (a janitor previewing). Render
  // nothing for everyone else — the standalone page adds its own notFound() so it still 404s.
  const { canManage, staffViewing } = await resolveSpaceManageAccess(
    space,
    viewerProfileId,
    caller?.webRole,
  )
  if (!canManage && !staffViewing) return null

  const brandName = space.brandName ?? space.name

  // PER-SPACE FUNCTION GATE (per-space-roles Phase 2). Email is PLAN-GATED (the on/off switch is the
  // plan's `email` entitlement) with an `admin` default role. The LIVE resolver (ADR-370) folds the role +
  // entitlement check PLUS the featureAllowed('space_email') plan-ladder check. A staff janitor keeps the
  // read-only preview. The separate per-space email kill-switch (isSpaceEmailEnabled) still governs SENDING.
  const caps = await getSpaceCapabilities(space, viewerProfileId, { freshMembership: true })
  const isOwner = !staffViewing && space.ownerProfileId === viewerProfileId
  // EMAIL-022: the Space's own public address, for every plan, behind its rollout switch. The owner's
  // own-domain door (EMAIL-011/012) stays below it; a free plan sees the locked note there.
  const inboxCard = isOwner && spaceInboxAddressesEnabled() ? await spaceInboxCard(space.id, space.slug) : null
  const identitySetup = isOwner
    ? <>
        {inboxCard}
        <EmailIdentitySetup spaceId={space.id} slug={space.slug} domain={space.domain} paidPlan={asSpacePlan(space.plan) !== 'free'} paid={asSpacePlan(space.plan) !== 'free' && spaceHasEntitlement(space, SPACE_EMAIL_CUSTOM_IDENTITY_KEY)} />
      </>
    : null
  if (!staffViewing && !(await spaceFunctionAccessLive(space, 'email', caps.role, space.plan))) {
    return (
      <>
      {identitySetup}
      <FeatureLockedNotice
        brandName={brandName}
        slug={space.slug}
        type={space.type}
        label="Email"
        // Plan-gated: no entitlement -> a plan nudge; entitlement present but role too low -> a team note.
        reason={spaceHasEntitlement(space, 'email') ? 'role' : 'plan'}
        canManageMembers={caps.canManageMembers}
        // ADR-518 Phase G: the tier range + placeholder price points on the plan gap.
        featureKey="space_email"
        currentPlan={space.plan}
      />
      </>
    )
  }
  // Not locked: the app opened above, so there is nothing left to draw here.
  return null
}

/** The Space address card's data: the address the Space has or would get, and its state. Null when the
 *  slug cannot carry a domain (the card then has nothing honest to offer). Fail-safe reads. */
export async function spaceInboxCard(spaceId: string, slug: string) {
  const root = spaceInboxRoot()
  const domain = root ? spaceInboxDomain(slug, root) : null
  if (!domain) return null
  const row = await readSpaceInboxAddress(spaceId)
  return (
    <SpaceInboxAddressCard
      spaceId={spaceId}
      slug={slug}
      address={row ? spaceInboxAddress(row.domain, row.local_part) : spaceInboxAddress(domain)}
      state={row?.state ?? null}
    />
  )
}
