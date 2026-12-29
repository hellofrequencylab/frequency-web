import { notFound, redirect } from 'next/navigation'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import {
  resolveSpaceManageAccess,
  getSpaceCapabilities,
} from '@/lib/spaces/entitlements'
import { AutomationBody } from './automation-body'
import { spaceAutomationAllowed } from '@/lib/spaces/automation-access'
import { consoleBack } from '@/lib/spaces/console-back'
import { SpaceEmailTabs } from '@/components/spaces/email/space-email-tabs'
import { envFlag } from '@/lib/env/string'
import { emailAppTakesOver } from '@/lib/spaces/email-app'

// OWNER AUTOMATION SURFACE (R5, business-accounts Automation). A centered, no-rail-less Focus surface at
// /spaces/<slug>/settings/automation, registered like the other owner settings sub-pages (it matches the
// /spaces/<slug>/settings pattern in page-chrome.ts, so it keeps the standard chrome). It resolves the
// Space, gates RENDER on canManage || staffViewing (404s otherwise so a non-editor / non-staff viewer
// cannot tell the surface exists), then wraps the chrome-free <AutomationBody> in the FocusTemplate.
//
// GATE: spaceAutomationAllowed, open on every plan since ADR-1709 (a free Space runs 1 automation and
// 100 runs a month, metered). When an operator override raises it, the body renders a plain upgrade
// notice (never a dead 404) so an owner sees "here's what this is + how to get it". Every WRITE action
// stays gated on canEditProfile server-side (in lib/spaces/automation.ts), so staff preview is read-only.
//
// VOICE (CONTENT-VOICE §10): plain labels, no narrated feelings, no em/en dashes.

export const metadata = {
  title: 'Automation',
}

export default async function SpaceAutomationPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ sequence?: string | string[] }>
}) {
  const { slug } = await params
  // EMAIL-166: ?sequence=<id> opens one sequence in the builder (behind SEQUENCES_BUILDER_ENABLED).
  const seqParam = (await searchParams).sequence
  const sequence = typeof seqParam === 'string' ? seqParam : undefined
  // EMAIL-199: with the Email app on, one sequence opens in the app (the rules and Autopilot stay on this page).
  const inApp = await emailAppTakesOver(slug)
  if (sequence && /^[0-9a-f-]{36}$/i.test(sequence) && inApp) redirect(`/spaces/${slug}/email/sequences/${sequence}`)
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

  // The automation entitlement gap keeps the plain framing + short description (like the Email surface's
  // locked branch); the full editor gets the wide framing. AutomationBody re-derives this same condition
  // so the two never diverge.
  const caps = await getSpaceCapabilities(space, viewerProfileId)
  const featureLocked = !staffViewing && !(await spaceAutomationAllowed(space))

  if (featureLocked) {
    return (
      <ConsoleFocusTemplate
        back={consoleBack(slug, 'resonance')}
        eyebrow={brandName}
        title="Automation"
        description="Rules and drip sequences for this space."
      >
        <AutomationBody slug={slug} sequence={sequence} />
      </ConsoleFocusTemplate>
    )
  }

  void caps
  return (
    <ConsoleFocusTemplate
      back={consoleBack(slug, 'resonance')}
      eyebrow={brandName}
      title="Automation"
      description={inApp ? 'Rules that fire on a trigger. Your email sequences and Autopilot are in Email.' : 'Set up rules that fire on a trigger, and drip sequences that email your own contacts on a schedule.'}
      width="wide"
    >
      {/* EMAIL-156 (plan 3.7): behind the Email Home switch, Sequences is one of the six Email tabs. EMAIL-224: not once
          the Email app is on, where this page is no longer part of Email. */}
      {envFlag('EMAIL_HOME_V2_ENABLED') && !inApp && <SpaceEmailTabs slug={slug} view="sequences" />}
      <AutomationBody slug={slug} sequence={sequence} inApp={inApp} />
    </ConsoleFocusTemplate>
  )
}
