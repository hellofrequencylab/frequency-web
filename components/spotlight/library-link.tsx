import Link from 'next/link'
import { LayoutGrid } from 'lucide-react'

// THE WAY BACK TO THE APP LIBRARY from a Spotlight editor. Both editors are opened from /apps (the member's own
// shelf, or a Space's with ?space=<slug>), so both headers and both dead ends link back there. One place, so
// the address and its name cannot drift between the four files that use it.

/** The library address: the member's shelf, or a Space's shelf when a slug is given. */
export function spotlightLibraryHref(slug?: string | null): string {
  return slug ? `/apps?space=${encodeURIComponent(slug)}` : '/apps'
}

/** The header link. Same shape as the "Space apps" link on the Space console home. */
export function SpotlightLibraryLink({ slug }: { slug?: string | null }) {
  return (
    <Link
      href={spotlightLibraryHref(slug)}
      prefetch={false}
      className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-border bg-surface px-4 text-body-sm font-semibold text-primary-strong hover:bg-primary-bg"
    >
      <LayoutGrid size={16} aria-hidden /> {slug ? 'Space apps' : 'My apps'}
    </Link>
  )
}
