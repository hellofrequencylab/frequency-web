import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { LineChart } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { isJanitor } from '@/lib/core/roles'
import { AdminFamilyTabs } from '@/components/frequency/admin/admin-family-tabs'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { UnderlineTabs } from '@/components/ui/underline-tabs'
import { GrowthTab } from '@/components/admin/insights/growth-tab'
import { ReadTab } from '@/components/admin/insights/read-tab'
import { OverviewTab } from '@/components/admin/insights/overview-tab'
import { EngagementTab } from '@/components/admin/insights/engagement-tab'
import { OutcomesTab } from '@/components/admin/insights/outcomes-tab'
import { IntelTab } from '@/components/admin/insights/intel-tab'
import { ExpansionTab } from '@/components/admin/insights/expansion-tab'
import { FinancialsTab } from '@/components/admin/insights/financials-tab'
import { TrafficTab } from '@/components/admin/insights/traffic-tab'
import { ExperienceTab } from './experience-tab'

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

const TAB_KEYS = ['overview', 'traffic', 'members', 'intel', 'expansion', 'financials'] as const

// Old tabs that merged into Traffic and Members (LIVE-4521). Their URLs redirect so bookmarks keep working.
const MERGED: Record<string, TabKey> = {
  google: 'traffic',
  read: 'members',
  growth: 'members',
  engagement: 'members',
  experience: 'members',
  outcomes: 'members',
}
type TabKey = (typeof TAB_KEYS)[number]

const TAB_LABEL: Record<TabKey, string> = {
  overview: 'Overview',
  traffic: 'Traffic',
  members: 'Members',
  intel: 'Marketing intel',
  expansion: 'Expansion',
  financials: 'Finances',
}

export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>
}) {
  const { webRole } = await requireAdmin('janitor', { staff: 'insights', staffLevel: 'read' })
  const janitor = isJanitor(webRole)

  const { tab: raw } = await searchParams
  if (raw && Object.hasOwn(MERGED, raw)) redirect(`/admin/insights?tab=${MERGED[raw]}`)
  // Finances is janitor-only; coerce a non-janitor (insights staff) away from it. Anything
  // unknown falls back to the Overview dashboard (LIVE-4520).
  const valid = (TAB_KEYS as readonly string[]).includes(raw ?? '') && (raw !== 'financials' || janitor)
  const tab: TabKey = valid ? (raw as TabKey) : 'overview'

  // The Overview dashboard lives at the bare route (LIVE-4520); the rest carry ?tab=.
  const href = (t: TabKey) => (t === 'overview' ? '/admin/insights' : `/admin/insights?tab=${t}`)
  const visible: TabKey[] = TAB_KEYS.filter((t) => t !== 'financials' || janitor)

  return (
    <AdminTemplate
      title="Insights"
      eyebrow="Vera AI"
      icon={LineChart}
      description="How this week went, in one screen: visitors, new members, RSVPs, hosts and money, the funnel, where people came from and what needs attention. Real people only."
      width="wide"
    >
      <AdminFamilyTabs page="/admin/insights" />

      <AdminSection>
        <UnderlineTabs
          activeHref={href(tab)}
          tabs={visible.map((t) => ({ href: href(t), label: TAB_LABEL[t] }))}
        />
      </AdminSection>

      <div className="mt-2">
        {tab === 'overview' && <OverviewTab />}
        {tab === 'traffic' && <TrafficTab />}
        {tab === 'members' && <MembersTab />}
        {tab === 'intel' && <IntelTab />}
        {tab === 'expansion' && <ExpansionTab />}
        {tab === 'financials' && <FinancialsTab />}
      </div>
    </AdminTemplate>
  )
}

// INSIGHTS > MEMBERS (LIVE-4521): who joined, who came back, who is stuck. The old Read, Growth,
// Engagement, Experience and Outcomes tabs, regrouped on one page in that order.
function MembersTab() {
  return (
    <div className="space-y-10">
      <Suspense fallback={<p className="text-body-sm text-muted">Loading the read...</p>}><ReadTab /></Suspense>
      <GrowthTab />
      <EngagementTab />
      <ExperienceTab />
      <Suspense fallback={<p className="text-body-sm text-muted">Loading outcomes...</p>}><OutcomesTab /></Suspense>
    </div>
  )
}
