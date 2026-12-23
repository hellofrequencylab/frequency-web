'use client'

import * as Sentry from '@sentry/nextjs'
import { useEffect } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'

/** The placeholder while a OneSky page reads the session and the chart. */
export function OneskyLoading() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6" aria-busy="true" aria-label="Loading OneSky">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-10 w-1/2 rounded-card" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-64 w-full rounded-card" />
    </div>
  )
}

/**
 * The recovery face for a OneSky page that failed. It reports the failure by its reference only: the
 * message of an error raised near a birth form can quote what a person typed, so it is neither logged
 * nor sent anywhere.
 */
export function OneskyError({ error, reset, back }: { error: Error & { digest?: string }; reset: () => void; back: { href: string; label: string } }) {
  const digest = error.digest ?? null
  useEffect(() => {
    Sentry.captureMessage('OneSky page failed', { level: 'error', extra: { digest } })
  }, [digest])
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center px-4">
      <EmptyState
        variant="error"
        title="OneSky hit a snag"
        action={
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button variant="secondary" onClick={reset}>Try again</Button>
            <Button asChild><Link href={back.href}>{back.label}</Link></Button>
          </div>
        }
      />
      <p role="alert" className="mt-3 max-w-prose text-center text-body-sm text-muted">OneSky did not load. Nothing was saved or sent. Try again, or go back to your apps.</p>
    </div>
  )
}
