// ─────────────────────────────────────────────────────────────────────────────
// CLASSIFIEDS & HOUSING SEEDER — the OPERATOR CONSOLE landing (Wave 1). The home for
// the tool: a start form (pick the vertical, paste the copied listing, add optional
// hints and photos) and the list of seeds by status, newest first.
//
// SERVER COMPONENT (PAGE-FRAMEWORK §5): gates entry (structure:write, the same
// capability every action re-checks), then reads the operator's seeds. Composes the
// kit — AdminTemplate / AdminSection / StatCard — never a hand-rolled layout. The
// interactive form + list live in thin client children.
// ─────────────────────────────────────────────────────────────────────────────

import { ClipboardPaste } from 'lucide-react'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminFamilyTabs } from '@/components/frequency/admin/admin-family-tabs'
import { listListingIntakes } from './actions'
import { StartImportForm } from './start-import-form'
import { IntakeList } from './intake-list'

export const metadata = { title: 'Listing Seeder · Admin' }

export const dynamic = 'force-dynamic'

export default async function ListingSeederPage() {
  // Gate: platform staff (web_role admin/janitor) OR any team staff role with structure:write — the
  // SAME union the /admin floor + the menu use, so whoever can SEE the menu item can open the page.
  // (The old getStaffMember-only gate was nulled by an unrelated view-as cookie and ignored web_role,
  // bouncing platform operators home even though the admin shell had already admitted them.)
  await requireAdmin('admin', { staff: 'structure', staffLevel: 'write' })

  const intakes = await listListingIntakes()

  const counts = {
    review: intakes.filter((i) => i.status === 'review').length,
    applied: intakes.filter((i) => i.status === 'applied').length,
    failed: intakes.filter((i) => i.status === 'failed').length,
  }

  return (
    <AdminTemplate
      title="Seeders"
      eyebrow="Platform"
      icon={ClipboardPaste}
      description="Paste a classifieds or housing listing you copied, add any photos, and Frequency extracts the fields for you to review and publish. Every seeded listing is held by Frequency until the original poster claims it."
      width="wide"
    >
      <AdminFamilyTabs page="/admin/listing-seeder" />
      <AdminSection title="Seed a listing" description="Pick the vertical, paste the copy, and add any photos. Frequency does the rest.">
        <StartImportForm />
      </AdminSection>

      <AdminSection title="At a glance" description="Where your seeds are in the pipeline.">
        <div className="grid grid-cols-3 gap-3">
          <StatCard bordered label="In review" value={counts.review} detail="need your review" href="#seeds" />
          <StatCard bordered label="Published" value={counts.applied} detail="live and claimable" />
          <StatCard bordered label="Failed" value={counts.failed} detail="recoverable" />
        </div>
      </AdminSection>

      <div id="seeds" className="scroll-mt-24">
        <AdminSection title="Seeds" description="Newest first. Open one to review its fields and publish it.">
          <IntakeList intakes={intakes} />
        </AdminSection>
      </div>
    </AdminTemplate>
  )
}
