import { SpacePageMissing } from '@/components/spaces/space-page-missing'
import { NOT_FOUND_METADATA } from '@/lib/seo/not-found-metadata'

// One robots directive in the head, never two (LIVE-214, ADR-1276): see the module.
export const metadata = NOT_FOUND_METADATA

// A page INSIDE a Space that is not there: a shop that is not published, a booking link with its end cut off.
// The Space itself was found (this Space's layout answers a missing one, and that lands on spaces/not-found.tsx),
// so it never says the Space is gone.
export default function SpacePageNotFound() {
  return <SpacePageMissing />
}
