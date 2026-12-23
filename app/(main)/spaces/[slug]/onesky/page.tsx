import Link from 'next/link'
import { notFound } from 'next/navigation'
import { FocusTemplate } from '@/components/templates'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { reportGate } from '@/lib/onesky/report-gate'
import { reportDeniedSpace } from '@/lib/onesky/report-denied'
import { ClientReports } from '@/components/onesky/client-reports'
import { BirthCity } from './birth-city'
import { checkReportAccess, prepareReport } from './actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'OneSky · Client reports', robots: { index: false, follow: false } }

export default async function ClientChartsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const gate = await reportGate(slug)
  if (gate.status === 'addon') {
    // An owner or admin whose Space does not hold client reports right now. Their own chart is unaffected.
    const { space } = gate
    return <FocusTemplate width="wide" eyebrow={space.name} title="OneSky"
      back={{ href: '/apps?space=' + encodeURIComponent(space.slug), label: 'Space apps' }}>
      <EmptyState variant="permission" title={'Client reports are not on for ' + space.name}
        description="This Space does not have client reports right now. Nothing was saved. Your own chart is still open to you."
        action={<Button asChild><Link href="/apps/onesky">Open your own chart</Link></Button>} />
    </FocusTemplate>
  }
  if (gate.status === 'closed') {
    // A person who can see this Space but may not prepare its reports gets a reason and a way back.
    // Everyone else gets "not found", as before.
    const denied = await reportDeniedSpace(slug)
    if (!denied) notFound()
    return <FocusTemplate width="wide" eyebrow={denied.name} title="OneSky" back={{ href: '/apps', label: 'My apps' }}>
      <EmptyState variant="permission" title="Client reports are for owners and admins"
        description={'Ask an owner or admin of ' + denied.name + ' to prepare the report, or to change your role in Team.'}
        action={<Button asChild><Link href="/apps/onesky">Open your own chart</Link></Button>} />
    </FocusTemplate>
  }
  const { space } = gate
  return <FocusTemplate width="wide" eyebrow={space.name} title="OneSky"
    back={{ href: '/apps?space=' + encodeURIComponent(space.slug), label: 'Space apps' }}
    description="Prepare a chart and a report for one person at a time.">
    <ClientReports key={space.slug} calculate={prepareReport.bind(null, space.slug)} allowed={checkReportAccess.bind(null, space.slug)} City={BirthCity} />
  </FocusTemplate>
}
