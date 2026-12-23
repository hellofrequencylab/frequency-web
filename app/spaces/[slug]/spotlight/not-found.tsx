import SpotlightNotFound from '@/app/spotlight/not-found'
import { NOT_FOUND_METADATA } from '@/lib/seo/not-found-metadata'

// A hidden Space Spotlight answers like a hidden personal one: "That Spotlight is not here", with a way on. A
// printed code can land here after an unpublish, and the site-wide 404 said only that the page does not exist.
// It names no Space, so it says the same thing for a hidden page and for one that never was.
export const metadata = NOT_FOUND_METADATA

export default SpotlightNotFound
