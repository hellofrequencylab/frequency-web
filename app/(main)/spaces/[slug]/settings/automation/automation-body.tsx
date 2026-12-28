import Link from 'next/link'
import { manageOwnerSchedule } from '@/lib/flowweb/schedule-actions'
import { FlowWebApp } from '@/components/flowweb/app'
import { getCallerProfile, isPlatformStaff } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import {
  resolveSpaceManageAccess,
  getSpaceCapabilities,
} from '@/lib/spaces/entitlements'
import { readImpersonation } from '@/lib/impersonation'
import { listAudienceTags } from '@/lib/spaces/audiences'
import { listSpaceSegments } from '@/lib/spaces/segments'
import { listPlatformFlows, listSequencePositions,
  listSequenceStepStats, listSpaceRules, listSpaceSequences, loadFunnelScorecard, type PlatformFlow } from '@/lib/spaces/automation'
import { automationWallSentence, resolveAutomationWall, spaceAutomationAllowed } from '@/lib/spaces/automation-access'
import { SectionHeader } from '@/components/ui/section-header'
import { StaffPreviewBanner } from '@/components/spaces/staff-preview-banner'
import { FeatureLockedNotice } from '@/components/spaces/feature-locked-notice'
import { SequencesPanel } from '@/components/spaces/automation/sequences-panel'
import { TemplatesPanel } from '@/components/spaces/automation/templates-panel'
import { DealEnrollQueue } from '@/components/spaces/automation/deal-enroll-queue'
import { HeldDripEmails } from '@/components/spaces/automation/held-drip-emails'
import { AwaitingApproval } from '@/components/spaces/automation/awaiting-approval'
import { PlatformFlows } from '@/components/spaces/automation/platform-flows'
import { OutreachInboxes } from '@/components/spaces/automation/outreach-inboxes'
import { loadOutreachInboxPanel } from '@/lib/comms/outreach-mailboxes'
import { isJanitor } from '@/lib/core/roles'
import { FunnelScorecard } from '@/components/spaces/automation/funnel-scorecard'
import { listHeldDripEmails } from '@/lib/spaces/drip-held'
import { listAwaitingApproval, recentLetGo } from '@/lib/spaces/drip-approval'
import { ApprovalNudge } from '@/components/spaces/automation/approval-nudge'
import { CREATOR_CALL_SPACE_SLUG } from '@/lib/events/creator-call'
import { envFlag } from '@/lib/env/string'
import { loadAutopilot } from '@/lib/spaces/autopilot-page'
import { AutopilotPanel } from '@/components/spaces/automation/autopilot-panel'
import { SequenceBuilder } from '@/components/spaces/automation/sequence-builder'
import { buildSequenceFlow, sequencePeople } from '@/lib/spaces/sequence-flow'

// AUTOMATION BODY — the chrome-free automation surface (rules + drip sequences), self-gating so it is
// safe to mount anywhere. It returns null when the viewer may not manage this Space (the page still 404s
// via its own gate). When automation is locked for a non-staff viewer it returns the FeatureLockedNotice
// (the page keeps the plain framing); otherwise the rules + sequences editors.
//
// STAFF PREVIEW (a janitor viewing a Space they don't manage): a Staff preview banner shows and the
// editors render read-only. Every WRITE action stays gated on canEditProfile server-side.

export async function AutomationBody({ slug, sequence: openSequence, inApp = false }: { slug: string; sequence?: string; inApp?: boolean }) {
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) return null

  const { canManage, staffViewing } = await resolveSpaceManageAccess(
    space,
    viewerProfileId,
    caller?.webRole,
  )
  if (!canManage && !staffViewing) return null

  const brandName = space.brandName ?? space.name
  const caps = await getSpaceCapabilities(space, viewerProfileId)

  // The `crm.space.automation` gate: the Space's plan must grant the automation entitlement. A staff
  // janitor keeps a read-only preview even when the plan lacks it (so staff can see the surface).
  // LIVE-432 names the wall through featureWallLabel (never the retired Collective label).
  if (!staffViewing && !(await spaceAutomationAllowed(space))) {
    const wall = await resolveAutomationWall()
    return (
      <FeatureLockedNotice
        brandName={brandName}
        slug={space.slug}
        type={space.type}
        label="Automation"
        reason="plan"
        canManageMembers={caps.canManageMembers}
        featureKey="space_automation"
        currentPlan={space.plan}
        planLine={automationWallSentence(wall, caps.canManageMembers)}
      />
    )
  }

  // RENDER is gated above, so these per-Space reads (each space_id-scoped + fail-safe) only run for an
  // authorized viewer. Tags + segments feed the audience pickers.
  // Keep the rest of Automation usable when a private-session check is unavailable.
  const ownSession = !staffViewing && await readImpersonation().then(stash => stash === null, () => false)
  const showFlowWeb = ownSession && !!viewerProfileId && space.status === 'active'
    && viewerProfileId === space.ownerProfileId && caps.canEditProfile
  const [sequences, tags, segments, held, schedules, awaiting, letGo] = await Promise.all([
    listSpaceSequences(space.id),
    listAudienceTags(space.id),
    listSpaceSegments(space.id),
    listHeldDripEmails(space.id),
    showFlowWeb && viewerProfileId ? manageOwnerSchedule(space.id, viewerProfileId, { command: 'status' }) : null,
    listAwaitingApproval(space.id),
    recentLetGo(space.id),
  ])
  // AUTOPILOT (EMAIL-139): behind SPACE_AUTOPILOT_ENABLED, never on the root Space (its mail is founder outreach).
  const autopilot = envFlag('SPACE_AUTOPILOT_ENABLED') && space.type !== 'root' ? await loadAutopilot(space.id) : null

  const segmentOptions = segments.map((s) => ({ id: s.id, name: s.name }))

  // ONE SEQUENCES BUILDER (EMAIL-166, screens D6 / P7): behind SEQUENCES_BUILDER_ENABLED, ?sequence=<id> opens one
  // sequence top to bottom (what starts it, each wait and email, the stop rules, Sends as) in place of the list.
  const builderOn = envFlag('SEQUENCES_BUILDER_ENABLED')
  const opened = builderOn && openSequence ? sequences.find((s) => s.id === openSequence) ?? null : null
  if (opened) {
    const [rules, positions, stepStats] = await Promise.all([
      listSpaceRules(space.id),
      listSequencePositions(space.id, opened.id),
      // EMAIL-188 (D6c): each email with what it did, behind its own switch.
      envFlag('SEQUENCE_STEP_STATS_ENABLED') ? listSequenceStepStats(space.id, opened).catch(() => null) : null,
    ])
    return (
      <SequenceBuilder spaceId={space.id}
        slug={space.slug}
        sequence={opened}
        flow={buildSequenceFlow(opened, rules)}
        readOnly={staffViewing}
        people={positions ? sequencePeople(opened.steps, positions) : undefined}
        stats={stepStats ?? undefined}
      />
    )
  }

  // FREQUENCY'S FLOWS (LIVE-3182): every email flow the platform runs, read-only, for staff on the root Space
  // only. Same Space check as Enroll from Deals below, plus the root type and a staff caller.
  const showPlatformFlows =
    space.slug === CREATOR_CALL_SPACE_SLUG && space.type === 'root' && (await isPlatformStaff())
  const platformFlows: PlatformFlow[] = showPlatformFlows
    ? await listPlatformFlows({ spaceId: space.id, slug: space.slug, sequences, held, segments: segmentOptions })
    : []

  const funnelScorecard = showPlatformFlows ? await loadFunnelScorecard().catch(() => null) : null
  const outreachInboxes = showPlatformFlows ? await loadOutreachInboxPanel().catch(() => null) : null

  return (
    <>
      {staffViewing && <StaffPreviewBanner spaceName={brandName} />}

      <div className="space-y-8">
        {showFlowWeb && viewerProfileId && <FlowWebApp key={space.id + viewerProfileId} spaceId={space.id}
          schedules={{ actor: viewerProfileId, initial: schedules?.ok ? schedules.state : null }} />}
        {/* THE WEEKLY SCORECARD (LIVE-3238): same staff-on-root gate as the flows list under it. */}
        {funnelScorecard && (
          <section>
            <SectionHeader title="Funnel scorecard" />
            <p className="mb-3 text-body-sm text-muted">
              Each step from a first visit to a walkthrough or a claimed Event: the last 7 days beside the 7
              days before. Counts only, no names. Staff only, read only.
            </p>
            <FunnelScorecard card={funnelScorecard} />
          </section>
        )}

        {/* OUTREACH INBOXES (EMAIL-112): the Gmail inboxes founder outreach sends from, their warm-up, today's
            sends, 14-day bounces and paused state. Same staff-on-root gate; only a Janitor or Admin may resume. */}
        {/* EMAIL-224: with the Email app on, sequences, Autopilot, the emails waiting for an OK and the sending inboxes
            live in Email, not here. This page keeps only what Email does not draw. */}
        {inApp && (
          <section aria-labelledby="automation-in-email">
            <SectionHeader title="Your emails moved to Email" id="automation-in-email" />
            <p className="mb-3 text-body-sm text-muted">
              Sequences, Autopilot, the emails waiting for your OK{outreachInboxes ? ' and the sending inboxes' : ''} are in the Email app now.
            </p>
            <ul className="flex flex-wrap gap-2">
              {[
                { href: `/spaces/${space.slug}/email/sequences`, label: 'Sequences' },
                ...(space.type !== 'root' ? [{ href: `/spaces/${space.slug}/email/autopilot`, label: 'Autopilot' }] : []),
                ...(outreachInboxes ? [{ href: `/spaces/${space.slug}/email/settings`, label: 'Sending inboxes' }] : []),
              ].map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="inline-flex min-h-11 items-center rounded-control border border-border bg-surface px-3 text-body-sm text-text hover:bg-canvas">{l.label}</Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {outreachInboxes && !inApp && (
          <section>
            <SectionHeader title="Outreach inboxes" />
            <p className="mb-3 text-body-sm text-muted">
              The Gmail inboxes founder outreach sends from. New inboxes warm up slowly: 5 a day in week 1, 10 in
              week 2, 20 in week 3, then 30. An inbox that bounces too much is paused until someone turns it back on.
            </p>
            <OutreachInboxes slug={space.slug} inboxes={outreachInboxes} canResume={isJanitor(caller?.webRole)} />
          </section>
        )}

        {showPlatformFlows && (
          <section>
            <SectionHeader title="Frequency's flows" />
            <p className="mb-3 text-body-sm text-muted">
              Every email Frequency sends, in one place. On means it sent in the last 30 days or has a send
              booked. Weak means it is on but nothing went out in 30 days. Off means it is switched off or a
              draft. Broken means a send failed or is stuck. Staff only, read only.
            </p>
            <PlatformFlows flows={platformFlows} />
          </section>
        )}

        {autopilot && !inApp && (
          <section id="autopilot">
            <SectionHeader title="Autopilot" />
            <AutopilotPanel spaceId={space.id}
              slug={space.slug}
              rows={autopilot.rows}
              missing={autopilot.missing}
              readOnly={staffViewing}
              sendsOnItsOwn={autopilot.sendsOnItsOwn === true}
              ownOpen={envFlag('SPACE_AUTOPILOT_SEND_OWN_ENABLED')}
              tally={autopilot.tally ?? { yes: 0, answered: 0 }}
              pausedItself={autopilot.pausedItself === true}
            />
          </section>
        )}

        {/* TEMPLATES (ADR-796, Decision 3): the blank-canvas "Rules" builder was removed (open-canvas
            automation is the named adoption killer). These ready-made sequences are the on-ramp: add one,
            review its steps, turn it on. A triggered template also wires the rule that auto-enrolls the
            right member on join, so a new member gets a welcome without the operator touching a builder. */}
        {!inApp && (<>
        <section>
          <SectionHeader title="Start from a template" />
          <p className="mb-3 text-body-sm text-muted">
            Add a ready-made sequence in one tap, then edit the steps to sound like you. It stays off until
            you turn it on.
          </p>
          <TemplatesPanel
            spaceId={space.id}
            slug={space.slug}
            existingSequenceNames={sequences.map((s) => s.name)}
            readOnly={staffViewing}
          />
        </section>

        <section id="drip-sequences">
          <SectionHeader title="Drip sequences" />
          <p className="mb-3 text-body-sm text-muted">
            A named series of timed emails to a chosen audience. Add steps in order and set how long
            to wait before each.
          </p>
          {builderOn && sequences.length > 0 && (
            <ul className="mb-4 flex flex-wrap gap-2" aria-label="Open a sequence">
              {sequences.map((q) => (
                <li key={q.id}>
                  <Link href={`/spaces/${space.slug}/settings/automation?sequence=${q.id}`} className="inline-flex min-h-11 items-center rounded-control border border-border bg-surface px-3 text-body-sm text-text hover:bg-canvas">
                    Open {q.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <SequencesPanel
            spaceId={space.id}
            slug={space.slug}
            sequences={sequences}
            tags={tags}
            segments={segmentOptions}
            readOnly={staffViewing}
          />
        </section>
        </>)}

        {/* ASK ME FIRST (EMAIL-132): emails an ask-first sequence is holding for the owner's OK. Shown only when one
            is waiting. */}
        {/* EMAIL-143 (screen S4): emails nobody answered in 48 hours were let go; say so, kindly, for a week. The
            one-time phone card follows the owner's first yes. */}
        {letGo > 0 && !staffViewing && !inApp && (
          <p className="rounded-card border border-border bg-surface p-4 text-body-sm text-text" role="status">
            {letGo === 1 ? '1 email was' : `${letGo} emails were`} let go this week because no one answered within 48
            hours. Nothing was sent. Turn on notifications to hear about the next one.
          </p>
        )}
        {!staffViewing && !inApp && <ApprovalNudge />}
        {awaiting.length > 0 && !inApp && (
          <section id="waiting" className="scroll-mt-24">
            <SectionHeader title={`Waiting for your OK (${awaiting.length})`} />
            <p className="mb-3 text-body-sm text-muted">
              These sequences ask before each email. Send it, or skip it. After 48 hours with no answer, that email is skipped.
            </p>
            <AwaitingApproval spaceId={space.id} slug={space.slug} rows={awaiting} readOnly={staffViewing} />
          </section>
        )}

        {/* HELD BY THE EMAIL CHECK (LIVE-3052): steps the runner refused to send, each fixable inline. Shown only
            when something is held. */}
        {/* EMAIL-228: with the Email app on, held emails are fixed on its Autopilot screen. */}
        {held.length > 0 && !inApp && (
          <section>
            <SectionHeader title={`Held by the email check (${held.length})`} />
            <p className="mb-3 text-body-sm text-muted">
              These did not send because something in them looked wrong. Fix each one, or stop emails to that person.
            </p>
            <HeldDripEmails spaceId={space.id} slug={space.slug} rows={held} readOnly={staffViewing} />
          </section>
        )}

        {/* ENROLL FROM DEALS (LIVE-2937): Frequency's own founder outreach. Lead-stage Deals go into a
            personal sequence only after a person reads each line and first email here. Nothing sends
            from this section; the personal drip runner sends on its schedule. */}
        {space.slug === CREATOR_CALL_SPACE_SLUG && (
          <section>
            <SectionHeader title="Enroll from Deals" />
            <p className="mb-3 text-body-sm text-muted">
              Start a personal sequence for leads on your pipeline. Read each person&apos;s line and first
              email, fix anything that is not true, and enroll only the ones you approve.
            </p>
            <DealEnrollQueue
              spaceId={space.id}
              slug={space.slug}
              sequences={sequences
                .filter((s) => s.mode === 'personal')
                .map((s) => ({ id: s.id, name: s.name, enabled: s.enabled }))}
              readOnly={staffViewing}
            />
          </section>
        )}
      </div>
    </>
  )
}
