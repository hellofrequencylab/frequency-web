import { Suspense } from 'react'
import { MemberHead } from '@/components/frequency/members/shared/member-head'
import { MembersBody } from '@/components/frequency/members/shared/members-body'
import { HubLinks } from '@/components/frequency/members/shared/hub-links'
import { hubLinks } from '@/components/frequency/members/shell/nav'
import { SettingsPanes, type SettingsPane } from './settings-panes'
import { PaneHead, PaneSubhead } from './pane-head'
import { AppearanceSection } from '@/app/(main)/settings/appearance/section'
import { NotificationsSection, ConsentSection } from '@/app/(main)/settings/notifications/section'
import { AccountPaneForm, PrivacyPane, LocationPane, FeedPane } from './connection-panes'
import { AccountSection, BlockedSection, YourDataSection } from '@/app/(main)/settings/account/section'
import { PlanSection } from '@/app/(main)/settings/billing/section'
import { MyMembershipsSection } from '@/app/(main)/settings/memberships/section'
import { InstallSettingsCard } from '@/components/push/install-card'
import { SELECTABLE_SKINS } from '@/lib/theme/skins'

// SETTINGS under Frequency (design_handoff/frequency/templates/members/Settings.html): "You /
// Settings", a side list and one pane at a time. Five panes (SCAN-1441, owner 2026-12-01: "5 tabs as
// proposed"), down from eight, because three of the eight held one or two controls and two things
// were called Privacy. The panes are the SAME section components (each with its own forms, server
// actions and Suspense), so nothing a member can change is lost, only regrouped:
//
//   Account           who you are signed in as and the ONE door to the profile editor, sign-in and
//                     password, your standing, your data (download, delete)
//   Notifications     the four-channel grid, push, quiet hours, texts, per-place mutes
//   Privacy           who can find you, location, matching, consent, blocked people
//   Plan and billing  your plan and payment, then the Spaces you belong to
//   Preferences       feed reach, install the app
//
// A merged tab's old name lives on as an anchor on its pane and as the id of its sub-heading, so
// every deep link written before the merge (#appearance, #connections, #location ...) still lands.

function Pending({ rows }: { rows: number }) {
  return (
    <div className="list" aria-hidden>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i}>
          <span className="ic" />
          <span className="grow stack mc-gap-6">
            <span className="mc-bar" />
            <span className="mc-bar short" />
          </span>
        </div>
      ))}
    </div>
  )
}

export function SettingsBody({ sessionId, payouts }: { sessionId?: string; payouts?: string }) {
  const panes: SettingsPane[] = [
    {
      key: 'account',
      label: 'Account',
      anchors: ['profile', 'data'],
      content: (
        <>
          <PaneHead title="Account" intro="Who you are signed in as, and how you sign in." />
          <Suspense fallback={<Pending rows={1} />}>
            <AccountPaneForm />
          </Suspense>
          <Suspense fallback={<Pending rows={2} />}>
            <AccountSection />
          </Suspense>
          <PaneSubhead id="data" title="Your data" intro="Download your data, erase saved drafts, or delete your account." />
          <Suspense fallback={<Pending rows={2} />}>
            <YourDataSection />
          </Suspense>
        </>
      ),
    },
    {
      key: 'notifications',
      label: 'Notifications',
      anchors: [],
      content: (
        <>
          <PaneHead title="Notifications" intro="Choose how and when Frequency contacts you. Changes save instantly." />
          <Suspense fallback={<Pending rows={6} />}>
            <NotificationsSection />
          </Suspense>
        </>
      ),
    },
    {
      key: 'privacy',
      label: 'Privacy',
      anchors: ['connections', 'location', 'matching', 'consent', 'blocked'],
      content: (
        <>
          <PaneHead title="Privacy" intro="Decide who can find you, what Frequency may use, and who you have blocked. Switches save instantly." />
          <PaneSubhead id="connections" title="Who can find you" intro="Whether you appear on boards and in the directory, and how precisely your location is shown." />
          <Suspense fallback={<Pending rows={4} />}>
            <PrivacyPane />
          </Suspense>
          <PaneSubhead id="location" title="Location" intro="Where you are based, and whether nearby shows where you are right now." />
          <Suspense fallback={<Pending rows={2} />}>
            <LocationPane />
          </Suspense>
          <div id="consent" className="scroll-mt-24">
            <Suspense fallback={<Pending rows={3} />}>
              <ConsentSection />
            </Suspense>
          </div>
          <div id="blocked" className="scroll-mt-24">
            <Suspense fallback={<Pending rows={2} />}>
              <BlockedSection />
            </Suspense>
          </div>
        </>
      ),
    },
    {
      key: 'membership',
      label: 'Plan and billing',
      anchors: ['plan', 'billing', 'memberships', 'payouts'],
      content: (
        <>
          <PaneHead title="Plan and billing" intro="Your plan and payment." />
          <Suspense fallback={<Pending rows={2} />}>
            <PlanSection sessionId={sessionId} payouts={payouts} />
          </Suspense>
          <PaneSubhead id="memberships" title="Spaces you belong to" intro="Open one, or leave it from here." />
          <Suspense fallback={<Pending rows={2} />}>
            <MyMembershipsSection />
          </Suspense>
        </>
      ),
    },
    {
      key: 'preferences',
      label: 'Preferences',
      anchors: ['feed', 'appearance', 'install'],
      content: (
        <>
          <PaneHead title="Preferences" intro="How Frequency works for you. Changes save instantly." />
          <PaneSubhead id="feed" title="Feed" intro="How far your feed reaches, and what it tells you." />
          <Suspense fallback={<Pending rows={2} />}>
            <FeedPane />
          </Suspense>
          {/* Appearance shows only when there is a theme to pick. Light or dark is gone: the app is
              always light (ADR-2033). */}
          {SELECTABLE_SKINS.length > 1 && (
            <>
              <PaneSubhead
                id="appearance"
                title="Appearance"
                intro={`Pick your theme (${SELECTABLE_SKINS.map((s) => s.label).join(' or ')}).`}
              />
              <Suspense fallback={<Pending rows={2} />}>
                <AppearanceSection />
              </Suspense>
            </>
          )}
          <PaneSubhead id="install" title="Install the app" intro="Put Frequency on your home screen and open it like any other app." />
          <InstallSettingsCard />
        </>
      ),
    },
  ]

  // A Stripe or Connect return lands on the pane that reads it.
  const initial = sessionId || payouts ? 'membership' : 'account'

  return (
    <MembersBody>
      <MemberHead kicker="You" title="Settings" />
      <SettingsPanes panes={panes} initial={initial} />
      <Suspense fallback={null}>
        <HubLinks title="Settings" links={(v) => hubLinks('/settings', v)} />
      </Suspense>
    </MembersBody>
  )
}
