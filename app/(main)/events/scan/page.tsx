import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getMyProfileId } from '@/lib/auth'
import { canSeedEvents } from '@/lib/events/seed/gate'
import { FocusTemplate } from '@/components/templates'
import { Creator } from './creator'

export const metadata = { title: 'Scan tickets' }

export const dynamic = 'force-dynamic'

// Poster capture — the entry to the Poster Events flow: photograph a town
// poster, ONE vision call turns it into an event draft, the editor opens next.
// The header link goes to /drafts, the ONE Drafts surface (owner ruling 2026-08-12,
// docs/NAMING.md): a captured event is a row kind there, beside the wizard drafts.
// Focus chrome (lib/layout/page-chrome.ts); the heavy lifting is the client
// island (downscale, deskew, crops all happen on-device).
export default async function ScanPosterPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/sign-in?next=/events/scan')

  const profileId = await getMyProfileId()
  if (!profileId) redirect('/events')

  // Does this caller also run the Event Seeder? If so the page offers the batch door beside
  // the member's own flow (ADR-997). Visibility only: the staging action re-runs the real
  // gate, so a browser that fakes its way to the button still gets nothing.
  const canSeed = await canSeedEvents()

  return (
    <FocusTemplate
      title="Capture an event poster"
      description="Snap a poster you spot around town. Vera reads it and builds an event draft you can tidy and post."
      back={{ href: '/events', label: 'Events' }}
      actions={
        <Link href="/drafts" className="text-body-sm font-medium text-primary-strong hover:underline">
          Drafts
        </Link>
      }
    >
      <Creator userId={user.id} canSeed={canSeed} />
    </FocusTemplate>
  )
}
