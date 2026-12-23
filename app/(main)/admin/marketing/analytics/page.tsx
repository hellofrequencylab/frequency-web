import { Suspense } from 'react'
import { AdminFamilyTabs } from '@/components/frequency/admin/admin-family-tabs'
import { AdminTemplate } from '@/components/templates'
import { PageModules } from '@/components/widgets/page-modules'
import { ShowingUpBand } from '@/components/admin/showing-up-band'

export const metadata = { title: 'Email stats · Admin' }

export const dynamic = 'force-dynamic'

// Marketing analytics (ADR-233 §3 Analytics). Module-driven (ADR-270/294): the page composes the
// shared AdminTemplate header (the marketing layout owns the capability gate), then renders
// <PageModules>, which lays out the analytics blocks — the North Star band, the practice-retention
// cohort heatmap, the CRM counts, and the email log — in the operator-chosen order. Each block is a
// self-fetching RSC in components/widgets/marketing/* isolated in its own <Suspense>, so a slow read
// never blocks the shell (ADR-233 §5) and staff arrange them from the on-page Settings → Layout panel.
// The launch north star (LIVE-809, ADR-1720) leads, fixed above the movable modules.
export default async function AnalyticsPage() {
  return (
    <AdminTemplate
      eyebrow="People & Messages"
      title="Marketing"
      description="Read-models off the one event backbone + the email log."
      width="wide"
    >
      <AdminFamilyTabs page="/admin/marketing/analytics" />

      <Suspense fallback={null}>
        <ShowingUpBand />
      </Suspense>
      <PageModules route="/admin/marketing/analytics" />
    </AdminTemplate>
  )
}
