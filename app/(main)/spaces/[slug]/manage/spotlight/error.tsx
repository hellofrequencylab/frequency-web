'use client'

import { useParams } from 'next/navigation'
import { RouteError } from '@/components/ui/route-error'
import { spotlightLibraryHref } from '@/components/spotlight/library-link'

// The Space Spotlight editor failed to load. Nothing was saved or lost by the failure: a retry reads the page
// again, and the Space's shelf in the library is one press away. RouteError reports the error.
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const params = useParams<{ slug?: string }>()
  const slug = typeof params?.slug === 'string' ? params.slug : null
  return (
    <RouteError
      error={error}
      reset={reset}
      title="The Spotlight editor did not load"
      description="It hit a snag on our end. The saved Spotlight has not changed. Try again, or go back to this Space's apps."
      homeHref={spotlightLibraryHref(slug)}
      homeLabel={slug ? 'Space apps' : 'My apps'}
    />
  )
}
