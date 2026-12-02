import 'server-only'
import { UnderlineTabs } from '@/components/ui/underline-tabs'
import { getCallerProfile } from '@/lib/auth'
import { getStaffMember } from '@/lib/staff'
import { canSeeAdminSection } from '@/lib/admin/nav'
import { adminTabFamily } from '@/lib/nav/studio'

// THE TAB STRIP OF AN ADMIN TAB FAMILY (SCAN-1446). Pages that do one job (the three seeders) are one
// sidebar link; this strip at the top of each page is how you move between them. It lists only the tabs
// the viewer can open (each tab's own page gate, the same check the sidebar uses), and draws nothing when
// fewer than two are left. Each page still gates itself (requireAdmin).

export async function AdminFamilyTabs({ page }: { page: string }) {
  const family = adminTabFamily(page)
  if (!family) return null
  const [profile, staff] = await Promise.all([getCallerProfile().catch(() => null), getStaffMember().catch(() => null)])
  if (!profile) return null
  const tabs = family.tabs.filter(({ leaf }) =>
    canSeeAdminSection({ href: leaf.href, label: leaf.label, min: leaf.min, staffDomain: leaf.staffDomain }, profile.community_role, profile.webRole, staff?.role ?? null),
  )
  if (tabs.length < 2) return null
  return <UnderlineTabs label={family.label} tabs={tabs.map((t) => ({ href: t.leaf.href, label: t.label }))} />
}
