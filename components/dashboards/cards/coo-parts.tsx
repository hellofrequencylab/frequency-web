import Link from 'next/link'
import type { ReactNode } from 'react'

// Small parts the COO cards share (LIVE-3747), so six cards say the same thing the same way.

/** What a card prints for a number its loader could not read. Never a zero. */
export const NOT_AVAILABLE = 'Not available'

/** A whole card whose loader did not answer. */
export function NotAvailable() {
  return <p className="text-body-sm text-muted">{NOT_AVAILABLE} right now.</p>
}

/** Quiet label and value rows under a card's big numbers. A row with an href opens the list behind it. */
export function Rows({ rows }: { rows: ReadonlyArray<{ label: string; value: ReactNode; href?: string }> }) {
  return (
    <ul className="mt-4 space-y-1 text-body-sm text-text">
      {rows.map((r) => (
        <li key={r.label} className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-muted">{r.label}</span>
          {r.href ? (
            <Link href={r.href} className="shrink-0 tabular-nums hover:underline">{r.value}</Link>
          ) : (
            <span className="shrink-0 tabular-nums">{r.value}</span>
          )}
        </li>
      ))}
    </ul>
  )
}

/** The link at the foot of a card, to the page behind it. */
export function OpenLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">{children}</Link>
}
