import Link from 'next/link'
import { Mail } from 'lucide-react'
import { emailThesePeopleHref } from '@/lib/spaces/email-these-people'

// EMAIL THESE PEOPLE (EMAIL-146, smart email plan 2.2). A short row of links on a list the Space team is
// looking at: each opens the email composer with that list already picked. The composer re-checks the key
// against the lists the Space offers, and the send path keeps every consent and suppression rule.

export function EmailThesePeopleLinks({ slug, lists }: { slug: string; lists: { key: string; label: string }[] }) {
  const links = lists.flatMap((l) => {
    const href = emailThesePeopleHref(slug, l.key)
    return href ? [{ ...l, href }] : []
  })
  if (!links.length) return null
  return (
    <nav aria-label="Email these people" className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="inline-flex items-center gap-2 text-body-sm font-semibold text-text">
        <Mail className="h-4 w-4 text-muted" aria-hidden="true" />
        Email these people
      </span>
      {links.map((l) => (
        <Link key={l.key} href={l.href} className="inline-flex min-h-11 items-center text-body-sm font-semibold text-primary-strong hover:underline">
          {l.label}
        </Link>
      ))}
    </nav>
  )
}
