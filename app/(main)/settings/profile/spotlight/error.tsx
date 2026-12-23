'use client'

import { RouteError } from '@/components/ui/route-error'
import { spotlightLibraryHref } from '@/components/spotlight/library-link'

// The member Spotlight editor failed to load. Nothing was saved or lost by the failure: a retry reads the page
// again, and the library is one press away. RouteError reports the error.
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <RouteError
      error={error}
      reset={reset}
      title="Your Spotlight editor did not load"
      description="It hit a snag on our end. Your saved page has not changed. Try again, or go back to your apps."
      homeHref={spotlightLibraryHref()}
      homeLabel="My apps"
    />
  )
}
