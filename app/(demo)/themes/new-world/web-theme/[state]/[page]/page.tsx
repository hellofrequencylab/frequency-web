import type { Metadata } from 'next'
import { NewWorldWebThemeFramePage } from '@/components/sites/new-world-web-theme-frame'

// The Web Theme acceptance screen's frame (BLD-214E): one more page of the kit (Ways in, Our story, Book). A page the kit does not
// ship answers 404. Staff only (requireAdmin in the body), never indexed.
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'New World web theme', robots: { index: false, follow: false } }

export default async function NewWorldWebThemeFramePageRoute({ params }: { params: Promise<{ state: string; page: string }> }) {
  const { state, page } = await params
  return <NewWorldWebThemeFramePage segment={state} page={page} />
}
