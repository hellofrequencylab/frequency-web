import { CalendarDays, CircleDashed, ClipboardList, Store, UserPlus, type LucideIcon } from 'lucide-react'
import type { EntryTemplateId } from '@/lib/entry-points/templates'

// One drawn icon per entry point template, in the soft chip the rest of the site uses. The templates used
// to print an emoji, which looks different on every phone and matches nothing else on the page.
const ICON: Record<EntryTemplateId, LucideIcon> = {
  event: CalendarDays,
  circle: CircleDashed,
  invite: UserPlus,
  waitlist: ClipboardList,
  partner: Store,
}

export function TemplateIcon({ id }: { id: string }) {
  const Icon = ICON[id as EntryTemplateId] ?? CircleDashed
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-primary-bg text-primary-strong" aria-hidden>
      <Icon className="h-4 w-4" />
    </span>
  )
}
