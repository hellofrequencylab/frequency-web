import Link from 'next/link'
import { ShieldCheck } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminSection, AdminTemplate } from '@/components/templates'
import { buttonClasses } from '@/components/ui/button'
import { SegmentedLinks } from '@/components/ui/segmented-control'
import { NewWorldConformanceReport } from '@/components/admin/new-world-conformance-report'
import { newWorldConformanceReport, type ConformanceRegister } from '@/lib/theme/new-world-conformance'

export const metadata = { title: 'New World checks · Admin' }

export const dynamic = 'force-dynamic'

// NEW WORLD CONFORMANCE (LIVE-2205; cut to the owner's Conformance acceptance screen in BLD-214D). Staff only. Runs the ten
// theme invariants against New World's real code on every load (newWorldConformance and newWorldConformanceReport in
// lib/theme/new-world-conformance.ts) for the register under test, Night or Day (?register=day), and lists each with its
// threshold, the measured value and Pass, Fail or Not checked, with the reason a check could not run here. Nothing on this
// page is a Space website, so no site theme CSS reaches it; only the failing pair's swatch wears New World's tokens.

const BASE = '/admin/appearance/conformance'

export default async function NewWorldConformancePage({ searchParams }: { searchParams: Promise<{ register?: string }> }) {
  await requireAdmin('janitor')
  const register: ConformanceRegister = (await searchParams).register === 'day' ? 'day' : 'night'
  const report = newWorldConformanceReport(register)

  return (
    <AdminTemplate
      icon={ShieldCheck}
      eyebrow="Theme Studio"
      title="New World checks"
      description="The ten rules every theme has to hold before an owner gets its settings, run live against New World's code each time this page loads."
      actions={
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedLinks
            label="Register under test"
            activeHref={register === 'day' ? `${BASE}?register=day` : BASE}
            links={[{ href: BASE, label: 'Night' }, { href: `${BASE}?register=day`, label: 'Day' }]}
          />
          <Link href="/admin/appearance/spotlight-layouts" className={buttonClasses('secondary', 'md')}>
            Spotlight layouts
          </Link>
        </div>
      }
    >
      <AdminSection>
        <NewWorldConformanceReport report={report} />
      </AdminSection>
    </AdminTemplate>
  )
}
