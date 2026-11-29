import { redirect } from 'next/navigation'

// /admin/work: RETIRED INTO TODAY (SCAN-1400, the "four places" plan, ADR-1994). The Console Work rollup
// (LIVE-2534) had its own rules ("Yours", "Unclaimed", "Live Plans"). Today replaces it: the same list a
// Space console shows, across every Space you run (/admin/today). An old link or bookmark lands there,
// and /admin/today runs the Console's gate itself.

export default function WorkPage() {
  redirect('/admin/today')
}
