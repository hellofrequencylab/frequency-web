import type { Metadata } from 'next'
import { getBuildViewer } from '@/lib/build-access/store'
import { buildGate } from '@/app/(brief)/build/_library/gate'
import { BuildShell } from '@/components/frequency/site/shell/library-chrome'
import { PrivatePageTracker } from '@/components/frequency/site/shell/private-page-tracker'
import { tryPlan } from '@/lib/apps/local-plan-action'
import { planPreview } from '@/lib/apps/local-pricing'
import { PlanBuilder } from '@/components/frequency/site/pages/app-studio/plan-builder'
import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Frequency Plan Builder',
  robots: LINK_ONLY_ROBOTS,
  referrer: 'no-referrer',
}

export default async function AppCatalogPage() {
  const locked = await buildGate('app-catalog', { bare: true })
  if (locked) return locked
  const { isStaff, openable } = await getBuildViewer()
  return (
    <BuildShell bare signedIn>
      <PlanBuilder testPlanAction={planPreview ? tryPlan : undefined} libraryHref={isStaff || openable.has('apps') ? '/build/apps' : undefined} />
      <PrivatePageTracker page="/build/app-catalog" />
    </BuildShell>
  )
}
