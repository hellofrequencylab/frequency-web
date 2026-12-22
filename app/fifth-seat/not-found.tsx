import { NOT_FOUND_METADATA } from '@/lib/seo/not-found-metadata'
import { SiteNotFound } from '@/components/frequency/site/shell/site-status'

// One robots directive in the head, never two (LIVE-214, ADR-1276): see the module.
export const metadata = NOT_FOUND_METADATA

// What a closed Fifth Seat page answers (LIVE-4600): the website's own not-found, inside the site shell
// the layout beside this file renders. It is the same body app/not-found.tsx gives an address with no
// route, on purpose, and it says nothing about this page.
export default function NotFound() {
  return <SiteNotFound />
}
