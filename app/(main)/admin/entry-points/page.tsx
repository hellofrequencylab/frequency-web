import { redirect } from 'next/navigation'
import { getCallerProfile } from '@/lib/auth'
import { Megaphone, QrCode, Users } from 'lucide-react'
import Link from 'next/link'
import { requireAdmin } from '@/lib/admin/guard'
import { isStaff } from '@/lib/core/roles'
import { staffCanNow } from '@/lib/staff'
import { buttonClasses } from '@/components/ui/button'
import { DashboardTemplate } from '@/components/templates/dashboard-template'
import { StatCard } from '@/components/ui/stat-card'
import { loadEntryPoints } from '@/app/(main)/entry-points/entry-points-data'
import { EntryPointsManager } from '@/app/(main)/entry-points/entry-points-client'

export const metadata = { title: 'Entry points · Admin' }

// The operator console's door to Entry points (Growth, Acquisition). The tool itself is the member page at
// /entry-points, free for every signed-in member; staff open it here so it sits inside the console with the
// rest of its section instead of in the member shell. Same gate as its menu row: host and up, or the
// marketing staff domain.
export const dynamic = 'force-dynamic'

export default async function AdminEntryPoints() {
  await requireAdmin('host', { staff: 'marketing' })
  const me = await getCallerProfile()
  if (!me) redirect('/sign-in?next=/admin/entry-points')
  const { cards, templates, destinationGroups, totalScans, signups } = await loadEntryPoints(me.id)
  // The flyer campaigns page had no link to it anywhere. Shown to whoever its own gate lets in.
  const canRunCampaigns = isStaff(me.webRole) || (await staffCanNow('marketing', 'read').catch(() => false))
  return (
    <DashboardTemplate
      eyebrow="Growth"
      title="Entry points"
      description="Pick a template, name it, and get a branded QR code plus a short link. Download the PNG or SVG. Every signup it brings in credits you."
      actions={canRunCampaigns ? <Link href="/admin/marketing/funnels" className={buttonClasses('secondary', 'sm')}>Flyer campaigns</Link> : undefined}
      stats={
        <>
          <StatCard label="Entry points" value={cards.length} icon={Megaphone} />
          <StatCard label="Total scans" value={totalScans} icon={QrCode} />
          <StatCard label="Signups credited" value={signups} icon={Users} />
        </>
      }
    >
      <EntryPointsManager cards={cards} destinationGroups={destinationGroups} templates={templates} />
    </DashboardTemplate>
  )
}
