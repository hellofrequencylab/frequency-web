import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { LineChart } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminFamilyTabs } from '@/components/frequency/admin/admin-family-tabs'
import { AdminTemplate } from '@/components/templates'
import { GrowthTab } from '@/components/admin/insights/growth-tab'
import { ReadTab } from '@/components/admin/insights/read-tab'
import { OverviewTab } from '@/components/admin/insights/overview-tab'
import { EngagementTab } from '@/components/admin/insights/engagement-tab'
import { OutcomesTab } from '@/components/admin/insights/outcomes-tab'
import { IntelTab } from '@/components/admin/insights/intel-tab'
import { TrafficTab } from '@/components/admin/insights/traffic-tab'
import { SearchTab } from '@/components/admin/insights/search-tab'
import { ExperienceTab } from './experience-tab'

export const metadata = { title: 'Insights · Admin' }

// The consolidated INSIGHTS suite (ADR-263): one tabbed surface that absorbed the six
// scattered analytics pages — the Read, Engagement, Outcomes, Marketing intel, Expansion,
// and Finances — so all the platform's analytics live in one place instead of six routes.
// Tabs are query-param views (the UnderlineTabs pattern, like /admin/members), so only the
// active tab's data loads and the URL stays shareable. The Overview dashboard is the default
// (LIVE-4520); Traffic and Members absorbed seven older tabs and pages (LIVE-4521). Finances is
// janitor-only; the other tabs admit insights staff too.
//
// EXPERIENCE (UX-MATURITY-PLAN Lift 1a + 7b) joins the suite rather than opening a seventh
// route: the plan is explicit that the journey funnels and the vitals budgets share ONE
// insights surface. Its tab component is colocated here (./experience-tab) because it is the
// only consumer of the two RPCs behind it.
export const dynamic = 'force-dynamic'

// Search (LIVE-4540): our Google rankings against competitors. The tab strip shows it after Traffic (lib/nav/studio.ts).
const TAB_KEYS = ['overview', 'traffic', 'members', 'search'] as const

// Old tabs that merged into Traffic and Members (LIVE-4521), Host health and Money (LIVE-4522). Their URLs
// redirect so bookmarks keep working.
const MOVED: Record<string, string> = {
  expansion: '/admin/hosts',
  financials: '/admin/money',
}
const MERGED: Record<string, TabKey> = {
  google: 'traffic',
  read: 'members',
  growth: 'members',
  engagement: 'members',
  experience: 'members',
  outcomes: 'members',
  intel: 'members',
}
type TabKey = (typeof TAB_KEYS)[number]

export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>
}) {
  await requireAdmin('janitor', { staff: 'insights', staffLevel: 'read' })

  const { tab: raw } = await searchParams
  if (raw && Object.hasOwn(MERGED, raw)) redirect(`/admin/insights?tab=${MERGED[raw]}`)
  if (raw && Object.hasOwn(MOVED, raw)) redirect(MOVED[raw])
  // Anything unknown falls back to the Overview dashboard (LIVE-4520).
  const valid = (TAB_KEYS as readonly string[]).includes(raw ?? '')
  const tab: TabKey = valid ? (raw as TabKey) : 'overview'

  // The Overview dashboard lives at the bare route (LIVE-4520); the rest carry ?tab=.
  const href = (t: TabKey) => (t === 'overview' ? '/admin/insights' : `/admin/insights?tab=${t}`)

  return (
    <AdminTemplate
      title="Insights"
      eyebrow="Vera AI"
      icon={LineChart}
      description="How this week went, in one screen: visitors, new members, RSVPs, hosts and money, the funnel, where people came from and what needs attention. Real people only."
      width="wide"
    >
      {/* One tab strip (LIVE-4522): the Insights family, Overview, Traffic and Members here plus Site health and
          the other family pages, each its own catalog leaf. */}
      <AdminFamilyTabs page="/admin/insights" active={href(tab)} />

      <div className="mt-2">
        {tab === 'overview' && <OverviewTab />}
        {tab === 'traffic' && <TrafficTab />}
        {tab === 'search' && <SearchTab />}
        {tab === 'members' && <MembersTab />}
      </div>
    </AdminTemplate>
  )
}

// INSIGHTS > MEMBERS (LIVE-4521): who joined, who came back, who is stuck. The old Read, Growth,
// Engagement, Experience and Outcomes tabs, regrouped on one page in that order, then Marketing intel
// without its forecast (LIVE-4523).
function MembersTab() {
  return (
    <div className="space-y-10">
      <Suspense fallback={<p className="text-body-sm text-muted">Loading the read...</p>}><ReadTab /></Suspense>
      <GrowthTab />
      <EngagementTab />
      <ExperienceTab />
      <Suspense fallback={<p className="text-body-sm text-muted">Loading outcomes...</p>}><OutcomesTab /></Suspense>
      <IntelTab />
    </div>
  )
}
