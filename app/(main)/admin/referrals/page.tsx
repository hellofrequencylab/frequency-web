import { redirect } from 'next/navigation'

// Referrals now live in Insights > Traffic (LIVE-4521). The old URL stays as a redirect so bookmarks and
// links in old reports keep working.
export default function ReferralsPage() {
  redirect('/admin/insights?tab=traffic')
}
