import type { Metadata } from 'next'
import { NewWorldWebThemeFramePage } from '@/components/sites/new-world-web-theme-frame'

// The Web Theme acceptance screen's frame (BLD-214E): a New World website's Home, drawn with no Frequency shell (like
// /themes/nocturne/demo) so the staff page at /admin/appearance/web-theme can show it in an iframe at a real desktop or phone width.
// Staff only (requireAdmin in the body), never indexed.
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'New World web theme', robots: { index: false, follow: false } }

export default async function NewWorldWebThemeFrameHome({ params }: { params: Promise<{ state: string }> }) {
  const { state } = await params
  return <NewWorldWebThemeFramePage segment={state} page="home" />
}
