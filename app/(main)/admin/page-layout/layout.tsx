import { requireAdmin } from '@/lib/admin/guard'

// Shared shell for the Page layout manager (staff, admin+). Wraps both sub-routes — the Chrome
// (right-rail) manager at /admin/page-layout and the Apps (per-scope override) manager at
// /admin/page-layout/apps — each drawing the shared tab strip under its own heading like every other staff page. The
// gate is applied here (defense in depth) and again in each page.

export default async function PageLayoutSectionLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin('admin')
  return <>{children}</>
}
