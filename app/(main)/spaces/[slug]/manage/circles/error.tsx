'use client'

import * as Sentry from '@sentry/nextjs'
import { useEffect } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'

// The Circles manager's own recovery state. Without it a failed load fell to the Spaces boundary,
// whose only link is the Spaces directory. This one keeps the owner beside their Space: try again,
// go back to the console tab the manager lives on, or go back to the Space's apps.
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const params = useParams<{ slug?: string }>()
  const slug = typeof params?.slug === 'string' ? params.slug : null
  useEffect(() => {
    console.error(error)
    Sentry.captureException(error)
  }, [error])
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center px-4">
      <EmptyState
        variant="error"
        title="Your Circles did not load"
        description="Nothing was changed. Try again, or go back to your Space."
        action={
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button variant="secondary" onClick={reset}>
              Try again
            </Button>
            {slug && (
              <Button asChild variant="secondary">
                <Link href={`/spaces/${slug}/manage?section=programs`}>Content</Link>
              </Button>
            )}
            <Button asChild>
              <Link href={slug ? `/apps?space=${encodeURIComponent(slug)}` : '/apps'}>Space apps</Link>
            </Button>
          </div>
        }
      />
    </div>
  )
}
