import Link from 'next/link'
import { ChevronsUpDown } from 'lucide-react'
import { getCallerProfile } from '@/lib/auth'
import { listOperatedSpaces } from '@/lib/spaces/operated'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'

// THE SPACE SWITCHER (EMAIL-185, screens D1-D9). The foot of the Email side nav names the Space you are in and,
// when you run more than one, opens a short list that jumps to the same Email Home in another Space. The list is
// the Spaces you own or are an admin of (listOperatedSpaces, request-cached); it never grants access, each Email
// page still checks the viewer itself. Fails quiet: no caller or no Space renders nothing.

function initial(name: string): string {
  return name.trim().charAt(0).toUpperCase() || 'S'
}

export async function EmailSpaceSwitcher({ slug }: { slug: string }) {
  const caller = await getCallerProfile().catch(() => null)
  if (!caller) return null
  const [space, operated] = await Promise.all([
    getVisibleSpaceBySlug(slug, caller.id).catch(() => null),
    listOperatedSpaces(caller.id),
  ])
  if (!space) return null
  const name = space.brandName?.trim() || space.name
  const others = operated.filter((s) => s.slug !== slug)

  const face = (
    <>
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-text text-body-sm font-bold text-surface"
      >
        {initial(name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body-sm font-semibold text-text">{name}</span>
        {others.length > 0 && <span className="block text-meta text-muted">Switch Space</span>}
      </span>
    </>
  )

  if (others.length === 0) {
    return <div className="mt-6 flex items-center gap-3 rounded-control border border-border px-3 py-2">{face}</div>
  }

  return (
    <details className="group mt-6">
      <summary
        aria-label={`Switch Space, now on ${name}`}
        className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-control border border-border px-3 py-2 hover:bg-surface-elevated [&::-webkit-details-marker]:hidden"
      >
        {face}
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted" aria-hidden />
      </summary>
      <ul className="mt-2 space-y-1" aria-label="Your Spaces">
        {others.map((s) => (
          <li key={s.id}>
            <Link
              href={`/spaces/${s.slug}/settings/email`}
              className="flex min-h-11 items-center gap-3 rounded-control px-3 text-body-sm text-muted hover:bg-surface-elevated hover:text-text"
            >
              <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-meta font-bold text-text">
                {initial(s.name)}
              </span>
              <span className="truncate">{s.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  )
}
