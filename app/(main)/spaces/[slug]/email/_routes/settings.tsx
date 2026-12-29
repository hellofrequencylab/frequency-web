import { notFound, redirect } from 'next/navigation'
import { getCallerProfile, isPlatformStaff } from '@/lib/auth'
import { spaceHasEntitlement } from '@/lib/spaces/entitlements'
import { asSpacePlan, SPACE_EMAIL_CUSTOM_IDENTITY_KEY } from '@/lib/pricing/plans'
import { isJanitor } from '@/lib/core/roles'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { loadEmailSettings } from '@/lib/spaces/email-settings'
import { brandEmailColors, readSpaceEmailStyle, readSpaceEmailVoice, spaceEmailColorDefaults, spaceEmailColors } from '@/lib/spaces/email-colors'
import { emailFaceNames } from '@/lib/theme/email-type'
import { EMAIL_BUTTON_SWATCHES } from '@/lib/spaces/email-settings-core'
import { listSpaceSuppressions } from '@/lib/spaces/email-analytics'
import { loadOutreachInboxPanel } from '@/lib/comms/outreach-mailboxes'
import { readSpaceInboxAddress, spaceInboxAddressesEnabled, spaceInboxRoot } from '@/lib/comms/space-inbox-address'
import { spaceInboxAddress, spaceInboxDomain } from '@/lib/comms/space-inbox-address-core'
import { CREATOR_CALL_SPACE_SLUG } from '@/lib/events/creator-call'
import { EmailSettingsScreen } from '@/components/frequency/email/settings'
import { EmailLoadFailed } from '@/components/frequency/email/home'
import { isPlatformSpace } from '@/lib/spaces/platform-email'
import { approverPhrase } from '@/lib/spaces/platform-email-core'
import { listEmailApprovers } from '@/lib/spaces/campaigns'

// EMAIL SETTINGS (EMAIL-198, canvas D9 / P11). The reads are the old Settings view's: the Space's email switch and
// what turning it off stops, its email colors, the outreach inboxes (staff on the root Space only), the sender (the
// owner only), and the people who left. Writes are the same gated actions.
// Drawn by the Email app's one path route ([...path]/page.tsx).

/** EMAIL SETTINGS (/email/settings). */
export async function EmailSettings({ slug }: { slug: string }) {
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const { space, readOnly, staffViewing } = app
  const caller = await getCallerProfile()
  const settings = await loadEmailSettings(space.id).catch(() => null)
  if (!settings) return <EmailLoadFailed title="Email settings" what="your email settings" />
  const showInboxes = space.slug === CREATOR_CALL_SPACE_SLUG && space.type === 'root' && (await isPlatformStaff())
  const isOwner = !staffViewing && space.ownerProfileId === (caller?.id ?? null)
  const paidPlan = asSpacePlan(space.plan) !== 'free'
  const root = isOwner && spaceInboxAddressesEnabled() ? spaceInboxRoot() : null
  const inboxDomain = root ? spaceInboxDomain(space.slug, root) : null
  const [inboxes, leftOut, inboxRow, approvers] = await Promise.all([
    showInboxes ? loadOutreachInboxPanel().catch(() => null) : Promise.resolve(null),
    // EMAIL-239: the whole list (hard max 200), so the counts above it are true, not the newest 20.
    listSpaceSuppressions(space.id, 200).catch(() => []),
    inboxDomain ? readSpaceInboxAddress(space.id).catch(() => null) : Promise.resolve(null),
    // EMAIL-218 (D9 Safety): Frequency's own emails wait for an approver; say who.
    isPlatformSpace(space.id).then((yes) => (yes ? listEmailApprovers().then((a) => approverPhrase(a, null)) : null)).catch(() => null),
  ])
  const colors = spaceEmailColors(space)
  const brand = spaceEmailColorDefaults(space).primary
  const accents = Object.fromEntries(EMAIL_BUTTON_SWATCHES.map((s) => [s.label, brandEmailColors(s.hex) as Record<string, string>]))
  return (
    <EmailSettingsScreen
      spaceId={space.id}
      slug={space.slug}
      readOnly={readOnly}
      emailOn={settings.emailOn}
      scheduled={settings.scheduled}
      sequences={settings.sequences}
      look={{ brand, current: colors.primary, style: readSpaceEmailStyle(space.preferences) as Record<string, string>, accents, canvas: colors.canvas, surface: colors.surface, text: colors.text, border: colors.border }}
      inboxes={inboxes ? { list: inboxes, canResume: isJanitor(caller?.webRole) } : null}
      sender={isOwner ? {
        spaceId: space.id,
        slug: space.slug,
        domain: space.domain ?? null,
        paidPlan,
        paid: paidPlan && spaceHasEntitlement(space, SPACE_EMAIL_CUSTOM_IDENTITY_KEY),
        address: inboxDomain ? { address: inboxRow ? spaceInboxAddress(inboxRow.domain, inboxRow.local_part) : spaceInboxAddress(inboxDomain), state: inboxRow?.state ?? null } : null,
      } : null}
      approvers={approvers}
      voice={{ ...readSpaceEmailVoice(space.preferences), faces: emailFaceNames() }}
      leftOut={leftOut.map((s) => ({ email: s.email, reason: s.reason, isGlobal: s.isGlobal, createdAt: s.createdAt, source: s.source }))}
    />
  )
}
