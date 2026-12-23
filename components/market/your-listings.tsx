import Link from 'next/link'
import type { MyListing } from '@/lib/marketplace/my-listings'

const STATUS: Record<string, string> = { active: 'Live', claimed: 'Taken', closed: 'Closed' }

/** The lister's way back to what they posted, live or closed. Draws nothing until they have one. */
export function YourListings({ listings }: { listings: MyListing[] | null }) {
  if (listings === null) {
    return <p role="alert" className="mt-8 text-body-sm text-muted">Your own listings could not be loaded. Refresh the page to try again.</p>
  }
  if (listings.length === 0) return null
  return (
    <section className="mt-8" aria-labelledby="your-listings">
      <h2 id="your-listings" className="text-body font-semibold text-text">Your listings</h2>
      <ul className="mt-3 space-y-2">
        {listings.map((l) => (
          <li key={l.id} className="flex items-center justify-between gap-3 rounded-card border border-border bg-surface p-3">
            <span className="min-w-0">
              <span className="block truncate text-body-sm font-medium text-text">{l.title}</span>
              <span className="text-meta text-muted">{l.takenDown ? 'Taken down after a report' : (STATUS[l.status] ?? l.status)}</span>
            </span>
            <Link href={l.editHref} aria-label={`Manage ${l.title}`} className="shrink-0 text-body-sm font-medium text-text underline">
              Manage
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
