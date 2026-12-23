import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { NOT_FOUND_METADATA } from '@/lib/seo/not-found-metadata'
import { spotlightLibraryHref } from '@/components/spotlight/library-link'

// The member Spotlight editor answers "not here" for a signed-out visitor or a session with no profile. It
// says so and points back to the app library, where the editor is opened from.
export const metadata = NOT_FOUND_METADATA

export default function NotFound() {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center px-4">
      <EmptyState
        variant="no-results"
        title="Your Spotlight editor is not here"
        description="Sign in as the member who owns the page, then open Spotlight from your apps."
        action={
          <Button asChild>
            <Link href={spotlightLibraryHref()}>My apps</Link>
          </Button>
        }
      />
    </div>
  )
}
