import Link from 'next/link'

// THE NEEDS-YOU LINE (SCAN-1397, ADR-1994). One summary line above the calendar: what is waiting on
// you, in Today's own words and Today's own count (calendar-today-line.tsx reads it), and one link to
// the Space's Today page, where each thing is answered. It used
// to be a strip of one chip per item, and fourteen overdue to-dos stacked over the month grid. The
// calendar shows time; Today holds the list.

export function SuiteNeedsYou({ summary, href }: { summary: string; href: string }) {
  if (!summary) return null
  return (
    <p className="cal-needs">
      <span className="cal-dot cal-dot-live fq-breathe" aria-hidden />
      <span className="cal-needs-t">Waiting on you: {summary}.</span>
      <Link className="cal-link cal-needs-go" href={href}>
        Open Today
      </Link>
    </p>
  )
}
