import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { NOT_FOUND_METADATA } from '@/lib/seo/not-found-metadata'
import { spotlightLibraryHref } from '@/components/spotlight/library-link'

// The Space Spotlight editor answers "not here" for someone who does not manage the Space, and for a Space that
// is missing, private to them, suspended or archived. One answer for all of them and no Space name, so the
// page tells a stranger nothing. A not-found file is given no route params, so the link is the member's own
// shelf, where the Spaces they do manage are listed.
export const metadata = NOT_FOUND_METADATA

export default function NotFound() {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center px-4">
      <EmptyState
        variant="no-results"
        title="This Spotlight editor is not open to you"
        description="Only people who manage a Space can edit its Spotlight. If that should be you, ask the owner to check your role."
        action={
          <Button asChild>
            <Link href={spotlightLibraryHref()}>My apps</Link>
          </Button>
        }
      />
    </div>
  )
}
