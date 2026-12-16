import { ArrowUpRight, Link2 } from 'lucide-react'
import { chipClasses } from '@/components/ui/chip'
import { todoDetails } from '@/lib/calendar/todo-details'

// A TO-DO'S LINKS, AS PILLS THAT READ AS LINKS (owner 2026-12-16: "Make it clear that these are links.
// Post them as pills in the collapsed state"). Each pill carries a link mark, the link colour, an arrow
// that says it opens elsewhere, and an underline on hover.
//
// A CLOSED TO-DO SHOWS A FEW, NOT ALL (owner 2026-12-16: "This page needs a way cleaner layout"): the first
// ones and a count of the rest, so a long project is not a wall of pills. Opening the to-do shows them all.
// On a wide page the pills sit on the to-do's own line (`inline`); elsewhere they sit just under it.

const SHOWN_BELOW = 3
const SHOWN_INLINE = 2

export function TodoLinkPills({ notes, collapsed = false, inline = false }: { notes: string | null | undefined; collapsed?: boolean; inline?: boolean }) {
  const { links } = todoDetails(notes)
  if (links.length === 0) return null
  const limit = !collapsed ? links.length : inline ? SHOWN_INLINE : SHOWN_BELOW
  const shown = links.slice(0, limit)
  const more = links.length - shown.length
  const layout = !collapsed
    ? 'plan-todo-links'
    : inline
      ? 'm-0 hidden min-w-0 max-w-1/2 flex-none list-none items-center gap-1.5 p-0 lg:flex'
      : 'plan-todo-links pb-2 pl-9 pr-1.5'
  return (
    <ul className={layout} data-plan-todo-pills={!collapsed ? 'open' : inline ? 'inline' : 'row'}>
      {shown.map((l) => (
        <li key={l.href} className="min-w-0 max-w-full">
          <a
            href={l.href}
            className={chipClasses(false, 'inline-flex max-w-full items-center gap-1.5 text-primary-strong hover:underline')}
            title={l.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 truncate">{l.label}</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
          </a>
        </li>
      ))}
      {more > 0 ? (
        <li className="whitespace-nowrap text-meta text-muted" data-plan-todo-pills-more title="Open the to-do to see every link">
          +{more} more
        </li>
      ) : null}
    </ul>
  )
}
