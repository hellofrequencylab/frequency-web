import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { CREATOR_CALL_SPACE_SLUG } from '@/lib/events/creator-call'

// Outreach emails the email check held (LIVE-3052) wait on a person, so they belong in Marketing's "Waiting on you".
// The fix itself lives in the Frequency Space automation console, which lists each one with an edit box.

export function HeldOutreachNotice({ count }: { count: number }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface p-4">
      <div className="min-w-0">
        <p className="font-medium text-text">
          {count} outreach {count === 1 ? 'email is' : 'emails are'} held by the email check
        </p>
        <p className="text-meta text-muted">Nothing flagged sends. Read each one, fix it, and it goes out on the next run.</p>
      </div>
      <Link
        href={`/spaces/${CREATOR_CALL_SPACE_SLUG}/settings/automation`}
        className="inline-flex items-center gap-1 text-meta font-semibold text-primary-strong hover:underline"
      >
        Fix them <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
      </Link>
    </div>
  )
}
