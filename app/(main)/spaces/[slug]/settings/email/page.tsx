import { notFound, redirect } from 'next/navigation'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess, getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { EmailBody } from './email-body'
import { consoleBack } from '@/lib/spaces/console-back'
import { emailAppTakesOver } from '@/lib/spaces/email-app'
import { appAddressForOldEmail } from '@/lib/spaces/email-app-core'

// THE OLD SPACE EMAIL PAGE (EMAIL-207). Email is the Email app at /spaces/<slug>/email (EMAIL-190 to EMAIL-205), so
// every visit here opens its new place there (appAddressForOldEmail keeps saved links working: ?edit=, ?to=,
// ?view=). The one thing left is the lock: a Space whose plan or role keeps email shut reads the notice (with the
// owner's address and own-domain setup) in the plain Focus frame, as before. Render gated on canManage or a staff
// preview (404 otherwise, so the page does not leak that a Space exists).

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

  // Not locked: the Email app is the one place for email (EMAIL-207).
  redirect(appAddressForOldEmail(slug, 'email', sp ?? {}))
}
