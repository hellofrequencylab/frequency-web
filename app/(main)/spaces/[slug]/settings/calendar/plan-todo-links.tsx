import { ArrowUpRight, Link2 } from 'lucide-react'
import { chipClasses } from '@/components/ui/chip'
import { todoDetails } from '@/lib/calendar/todo-details'

// A TO-DO'S LINKS, AS PILLS THAT READ AS LINKS (owner 2026-12-16: "Make it clear that these are links.
// Post them as pills in the collapsed state"). Each pill carries a link mark, the link colour, an arrow
// that says it opens elsewhere, and an underline on hover. The same row is drawn under a closed to-do
// and inside an open one, so the links are one tap away without opening anything.

export function TodoLinkPills({ notes, collapsed = false }: { notes: string | null | undefined; collapsed?: boolean }) {
  const { links } = todoDetails(notes)
  if (links.length === 0) return null
  return (
    <ul className={collapsed ? 'plan-todo-links pb-2 pl-9 pr-1.5' : 'plan-todo-links'} data-plan-todo-pills={collapsed ? 'row' : 'open'}>
      {links.map((l) => (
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
    </ul>
  )
}
