import { chipClasses } from '@/components/ui/chip'
import { labelClasses } from '@/components/ui/field'
import { findProjectLinks } from '@/lib/calendar/project-links'

// THE LINKS ROW (owner ask 2026-12-02: "I want all the links in projects / deals to be clickable. The aim
// is to easily be able to pop open their event, website, socials, relevant links"). Near the top of every
// project's drawer: one chip per link the project holds, from its saved links and from anything written
// in its notes (Website, Instagram, Facebook, YouTube, Claim link, Event, an email, a phone). Web links
// open in a new tab; an email opens the mail app, a phone the dialer. Draws nothing when there are none.

export function ProjectLinkChips({ notes, links }: { notes: string | null | undefined; links: readonly { url: string; label?: string | null }[] }) {
  const found = findProjectLinks(notes, links)
  if (found.length === 0) return null
  return (
    <div className="space-y-1" data-project-links>
      <p className={labelClasses}>Links</p>
      <ul className="flex flex-wrap gap-2">
        {found.map((l) => {
          const web = l.kind !== 'email' && l.kind !== 'phone'
          return (
            <li key={l.href} className="min-w-0 max-w-full">
              <a
                href={l.href}
                className={chipClasses(false, 'max-w-full truncate')}
                data-link-kind={l.kind}
                title={l.href.replace(/^(mailto|tel):/, '')}
                {...(web ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                {l.label}
              </a>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
