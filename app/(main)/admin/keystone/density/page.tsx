import { redirect } from 'next/navigation'

// Density by city now lives on Host health (/admin/hosts), as one city table beside the hosts (LIVE-4522).
// The old URL stays as a redirect so bookmarks keep working.
export default function KeystoneDensityPage() {
  redirect('/admin/hosts')
}
