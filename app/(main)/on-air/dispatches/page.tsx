// The Dispatch archive (On Air P2, ADR-229) — every past Dispatch from Vera,
// newest first, replayed straight from the cache. No live Vera here, by design:
// what she said is what stays said.

import { formatDateWeekday } from '@/lib/format-date'
import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Radio, ChevronRight } from 'lucide-react'
import { getMyProfileId } from '@/lib/auth'
import { listDispatches } from '@/lib/vera-dispatch'
import { dispatchDay, previousDispatchDay } from '@/lib/on-air/dispatch-day'
import { z } from 'zod'
import { FocusTemplate } from '@/components/templates'
import { EmptyState } from '@/components/ui/empty-state'
import { buttonClasses } from '@/components/ui/button'

export const metadata: Metadata = {
  title: 'Dispatches from Vera',
  description: 'Your past assignments, saved.',
}

// `d.day` IS THE COMMUNITY'S CALENDAR DAY (HOME_TZ), because that is the key the Dispatch is
// minted and de-duplicated under — `dispatchDay()` in lib/on-air/dispatch-day.ts, one row per
// (profile, community day). Today / Yesterday are compared in that SAME zone, by importing the
// same function rather than re-deriving the string here.
//
// This comment used to say the opposite, and it was honest at the time: the key really was the
// server's UTC day, so labelling in HOME_TZ while the key stayed UTC would have been the bug
// pointed the other way (a Dispatch written at 6pm Pacific stops reading "Today" the instant it is
// saved). SCAN-106 moved the key and this label together, in one change, which is what that note
// asked for.
//
// The full-date fallback still anchors at NOON UTC and formats in UTC. That is not a zone claim —
// `day` is already a plain YYYY-MM-DD, and a noon anchor is the safe way to render exactly that
// calendar date without a DST shift dragging it across a boundary.
function dayLabel(day: string, today: string, yesterday: string): string {
  if (day === today) return 'Today'
  if (day === yesterday) return 'Yesterday'
  return formatDateWeekday(`${day}T12:00:00Z`, 'UTC')
}

const pageSize = 30

export default async function DispatchesPage({ searchParams }: {
  searchParams: Promise<{ before?: string | string[] }>
}) {
  const profileId = await getMyProfileId()
  if (!profileId) redirect('/sign-in')

  const before = z.iso.date().safeParse((await searchParams).before).data
  const rows = await listDispatches(profileId, pageSize + 1, before).catch(() => null)
  const dispatches = rows?.slice(0, pageSize) ?? []
  const older = rows && rows.length > pageSize ? dispatches.at(-1)?.day : null
  const now = new Date()
  const today = dispatchDay(now)
  const yesterday = previousDispatchDay(now)

  return (
    <FocusTemplate
      eyebrow="Mindless"
      title="Dispatches from Vera"
      description="Your first saved Dispatch each day."
      back={{ href: '/on-air', label: 'Mindless' }}
      width="narrow"
    >
      {before && <Link className="mb-3 inline-block text-primary-strong underline" href="/on-air/dispatches">Latest Dispatches</Link>}
      {!rows ? (
        <EmptyState
          variant="error"
          title="We couldn’t load your Dispatches"
          description="Please try again in a moment."
        />
      ) : before && !dispatches.length ? (
        <EmptyState variant="no-results" title="No older Dispatches" />
      ) : dispatches.length === 0 ? (
        <EmptyState
          icon={Radio}
          title="No Dispatches yet"
          description="Tune out once and Vera sends your first assignment."
          action={
            <Link
              href="/on-air"
              className={buttonClasses('primary')}
            >
              Tune out
            </Link>
          }
        />
      ) : (
        <ul className="space-y-2.5">
          {dispatches.map((d) => (
            <li
              key={d.day}
              className="rounded-card border border-border bg-surface px-4 py-3 lift-1"
            >
              <p className="flex items-center gap-1.5 text-2xs font-bold uppercase tracking-widest text-muted">
                <Radio className="h-3 w-3 text-primary" /> {dayLabel(d.day, today, yesterday)}
              </p>
              <p className="mt-1.5 text-body-sm font-medium leading-relaxed text-text">{d.copy}</p>
              {d.actionHref && (
                <Link
                  href={d.actionHref}
                  className="mt-2 inline-flex items-center gap-1 text-meta font-semibold text-primary-strong hover:underline"
                >
                  {d.actionLabel} <ChevronRight className="h-3 w-3" />
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
      {older && (
        <Link href={`/on-air/dispatches?before=${older}`} className="mt-4 inline-block text-primary-strong underline">
          Older Dispatches
        </Link>
      )}
    </FocusTemplate>
  )
}
