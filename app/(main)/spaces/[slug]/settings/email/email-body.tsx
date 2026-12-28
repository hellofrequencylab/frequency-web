import { Suspense } from 'react'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess, getSpaceCapabilities, spaceHasEntitlement } from '@/lib/spaces/entitlements'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { isSpaceEmailEnabled } from '@/lib/spaces/email-toggle'
import { countMonthSends } from '@/lib/spaces/email'
import { MeterUpsell } from '@/components/pricing/meter-upsell'
import { getSpaceCampaignLook, isDesignedCampaign, loadEditableSpaceCampaign } from '@/lib/spaces/campaigns'
import { redirect } from 'next/navigation'
import { emailAppTakesOver } from '@/lib/spaces/email-app'
import { emailTabHref } from '@/lib/spaces/email-app-core'
import { listAudienceTags, MEMBER_SEGMENT_TOPIC } from '@/lib/spaces/audiences'
import { listSpaceSegments } from '@/lib/spaces/segments'
import { loadSpaceBroadcastSegments } from '@/lib/spaces/broadcast-audience'
import { presetSegmentKey } from '@/lib/spaces/email-these-people'
import { presetSavedAudience } from '@/lib/spaces/email-audiences-core'
import { emailStartDraft, type EmailStartKind } from '@/lib/spaces/email-starts'
import { DEFAULT_EMAIL_TOPIC } from '@/lib/spaces/email-topics'
import { listSpaceEmailTemplates } from '@/lib/spaces/email-templates'
import { SectionHeader } from '@/components/ui/section-header'
import { StaffPreviewBanner } from '@/components/spaces/staff-preview-banner'
import { FeatureLockedNotice } from '@/components/spaces/feature-locked-notice'
import { EmailEnableCard } from '@/components/spaces/email/email-enable-card'
import { designerVersion } from '@/lib/email-studio/designer-flag'
import { envFlag } from '@/lib/env/string'
import { WriterSwitch } from '@/components/spaces/email/writer-switch'
import { CampaignList } from '@/components/spaces/email/campaign-list'
import { AnalyticsPanel } from '@/components/spaces/email/analytics-panel'
import { OutcomesPanel } from '@/components/spaces/email/outcomes-panel'
import { SuppressionList } from '@/components/spaces/email/suppression-list'
import { EmailIdentitySetup } from '@/components/spaces/email/email-identity-setup'
import { SpaceInboxAddressCard } from '@/components/spaces/email/space-inbox-address-setup'
import { readSpaceInboxAddress, spaceInboxAddressesEnabled, spaceInboxRoot } from '@/lib/comms/space-inbox-address'
import { spaceInboxAddress, spaceInboxDomain } from '@/lib/comms/space-inbox-address-core'
import { asSpacePlan, SPACE_EMAIL_CUSTOM_IDENTITY_KEY } from '@/lib/pricing/plans'
import { RecentSends } from '@/components/spaces/email/recent-sends'

// EMAIL BODY — the chrome-free campaign-authoring surface, lifted out of the standalone /settings/email
// page (Stage D2) so it renders in TWO places from one source: (1) that page, wrapped in its FocusTemplate
// chrome, and (2) INLINE in the Space profile body as the Email `?panel=` workspace
// (components/spaces/workspace/space-body-panel.tsx). It owns NO page chrome (the caller frames it) and
// SELF-GATES server-side so it is safe to mount anywhere: it returns null when the viewer may not manage
// this Space (the standalone page still 404s via its own gate, so a null here never renders a bare 200).
// When email is locked for a non-staff viewer it returns the FeatureLockedNotice (the caller keeps the
// plain framing); otherwise the enable gate, composer, deliverability, and campaign list.
//
// LIVE-293: the Space Message center is retired, and this surface inherited the one thing it did that
// Email could not — an AUDIENCE PICKER that targets all members, one membership tier, one of the Space's
// circles, or one event's RSVPs. `loadSpaceBroadcastSegments` is the same resolver that console used, so
// the segment list is unchanged; only the surface moved. The composer sends the chosen key as the
// `memberSegment` filter facet, and lib/spaces/audiences.ts pairs it to this Space's own contacts BY
// EMAIL (never by profile_id, which is NULL by law on a tenant space, ADR-624) and pins the send to the
// Marketing topic. The DM and Dispatch lanes of the old console were dropped on purpose.
//
// STAFF PREVIEW (a janitor viewing a Space they don't manage): a Staff preview banner shows and the
// composer / enable card render read-only. Every WRITE action stays gated on canEditProfile server-side.
// VOICE (CONTENT-VOICE §10): plain labels, no narrated feelings, no em/en dashes.

export async function EmailBody({ slug, editId, to, start }: { slug: string; editId?: string; to?: string; start?: EmailStartKind }) {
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

  // RENDER is already gated on canManage || staffViewing above, so these per-Space reads (each
  // space_id-scoped + fail-safe) only run for an authorized viewer. Segments + templates (ADR-380) feed
  // the composer's audience + template pickers.
  const [emailOn, tags, segments, memberSegments, templates, editing] = await Promise.all([
    isSpaceEmailEnabled(space.id),
    listAudienceTags(space.id),
    listSpaceSegments(space.id),
    // The member segments the retired Message center offered (LIVE-293). Only the segments with someone
    // in them are listed by the resolver, so an empty tier or circle never appears as a dead option.
    loadSpaceBroadcastSegments(space.id),
    listSpaceEmailTemplates(space.id),
    // A draft or failed campaign the owner reopened from the list below. Null when it is not theirs to edit.
    editId && !staffViewing ? loadEditableSpaceCampaign(space.id, editId) : null,
  ])

  // A designed email keeps its words in blocks, so it opens in the email designer, never blank here.
  if (editing && !editing.body.trim() && (await isDesignedCampaign(editing.id, space.id))) {
    // EMAIL-174: the redesigned designer opens that exact draft, not the newest one.
    if (designerVersion()) redirect(`/spaces/${space.slug}/marketing?open=${editing.id}`)
    redirect(`/spaces/${space.slug}/marketing`)
  }

  // EMAIL THESE PEOPLE (EMAIL-146): a list the Space itself offers, picked before the owner types a word.
  // EMAIL-168: Theme or Plain. Read on its own so the page never depends on the column being there.
  const lookOn = envFlag('EMAIL_PLAIN_LOOK_ENABLED')
  const editingLook = editing && lookOn ? await getSpaceCampaignLook(space.id, editing.id) : 'theme'
  const preset = editing ? null : presetSegmentKey(to, memberSegments.map((m) => m.key))
  // EMAIL AUDIENCES (EMAIL-154): "Email these people" on a saved audience, a tag or everyone, again only a
  // list this Space has. It also starts on the marketing consent bar; the owner may pick another topic.
  const savedPreset = editing || preset ? null : presetSavedAudience(to, segments, tags)
  // EMAIL HOME (EMAIL-150): "Or start from" opens the writer with a plain first draft in the Space's name.
  const started = !editing && start ? emailStartDraft(start, brandName) : null
  // EMAIL-172: with the tabbed Email (Home / Emails / Results / Settings) and the new writer both on, the writer
  // view is ONLY the writer. The address and sender cards live on Settings, the numbers on Results and the list
  // on Emails, so New email opens straight onto the email instead of below three setup cards.
  const writerOnly = envFlag('EMAIL_HOME_V2_ENABLED') && envFlag('EMAIL_EDITOR_V2_ENABLED')

  return (
    <>
      {staffViewing && <StaffPreviewBanner spaceName={brandName} />}

      <div className="space-y-8">
        {!writerOnly && identitySetup}
        {!emailOn && (
          <EmailEnableCard spaceId={space.id} slug={space.slug} readOnly={staffViewing} />
        )}

        {/* Phase 4 (docs/VALUE-LADDER.md): the space_email meter had a surface only on the LOCKED
            state, so the Space actually sending saw no allowance here. This is the in-context prompt
            at 80% of the monthly send allowance. Streamed so the head-only count never blocks the
            composer (PAGE-FRAMEWORK §5). It refuses no send: the only live throttle is the per-day
            deliverability cap in lib/spaces/email.ts, which is not a plan limit. */}
        <Suspense fallback={null}>
          <SendAllowancePrompt spaceId={space.id} slug={space.slug} plan={space.plan} />
        </Suspense>

        <section>
          {!writerOnly && <SectionHeader title={editing ? 'Edit campaign' : 'New campaign'} />}
          <WriterSwitch
            phoneWriter={envFlag('EMAIL_EDITOR_V2_ENABLED')}
            lookSwitch={lookOn}
            brandName={brandName}
            key={editId ?? (preset ? `to-${preset}` : savedPreset ? `to-${to}` : start ? `start-${start}` : 'new')}
            unavailable={Boolean(editId) && !editing && !staffViewing}
            initial={
              editing
                ? { id: editing.id, subject: editing.subject, body: editing.body, topic: editing.topic, filter: editing.filter, preheader: editing.preheader, look: editingLook }
                : preset
                  ? { subject: started?.subject ?? '', body: started?.body ?? '', topic: MEMBER_SEGMENT_TOPIC, filter: { tag: null, memberSegment: preset } }
                  : savedPreset
                    ? { subject: started?.subject ?? '', body: started?.body ?? '', topic: MEMBER_SEGMENT_TOPIC, filter: savedPreset }
                  : started
                    ? { subject: started.subject, body: started.body, topic: DEFAULT_EMAIL_TOPIC, filter: { tag: null } }
                    : undefined
            }
            spaceId={space.id}
            slug={space.slug}
            tags={tags}
            segments={segments.map((s) => ({ id: s.id, name: s.name }))}
            memberSegments={memberSegments.map((m) => ({ key: m.key, label: m.label }))}
            templates={templates.map((t) => ({
              id: t.id,
              name: t.name,
              subject: t.subject,
              body: t.body,
            }))}
            canSend={emailOn}
            readOnly={staffViewing}
          />
        </section>

        {!writerOnly && (
          <>
        <section>
          <div className="space-y-6">
            <Suspense fallback={null}>
              <OutcomesPanel spaceId={space.id} />
            </Suspense>
            <Suspense fallback={null}>
              <AnalyticsPanel spaceId={space.id} />
            </Suspense>
            <Suspense fallback={null}>
              <SuppressionList spaceId={space.id} />
            </Suspense>
            <Suspense fallback={null}>
              <RecentSends spaceId={space.id} />
            </Suspense>
          </div>
        </section>

        <section id="campaigns" className="scroll-mt-24">
          <SectionHeader title="Campaigns" />
          <Suspense fallback={<CampaignsSkeleton />}>
            <CampaignList spaceId={space.id} editSlug={!staffViewing && caps.canEditProfile ? space.slug : undefined} showResponses={!staffViewing && caps.canEditProfile &&
              await spaceFunctionAccessLive(space, 'inbox', caps.role, space.plan)} />
          </Suspense>
        </section>
          </>
        )}
      </div>
    </>
  )
}

// The monthly send-allowance prompt (Phase 4). Self-fetching so the composer paints first. The count
// is a head-only read of the SAME window the meter is denominated in (this calendar month), fail-safe
// 0 so a read error never invents usage. Display only.
async function SendAllowancePrompt({
  spaceId,
  slug,
  plan,
}: {
  spaceId: string
  slug: string
  plan?: string | null
}) {
  const sends = await countMonthSends(spaceId)
  return (
    <MeterUpsell
      featureKey="space_email"
      currentTier={plan}
      usage={sends}
      upgradeHref={`/spaces/${slug}/settings/billing`}
    />
  )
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

// Dimension-matched skeleton for the streamed campaign list (no CLS, PAGE-FRAMEWORK §5.4).
function CampaignsSkeleton() {
  return (
    <div className="space-y-px rounded-card border border-border bg-surface p-2 lift-1">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="h-14 animate-pulse rounded-control bg-surface-elevated/50" />
      ))}
    </div>
  )
}
