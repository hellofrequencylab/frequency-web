'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'

/** "This Space is here, this page of it is not", with the way back to the Space. */
export function SpacePageMissing() {
  const slug = useParams<{ slug?: string }>()?.slug
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center px-4">
      <EmptyState
        variant="no-results"
        title="That page isn't open"
        description="This Space may not have it turned on, or the link is missing its end. Everything else is on the Space's page."
        action={
          <Button asChild>
            <Link href={slug ? `/spaces/${slug}` : '/spaces/directory'}>{slug ? 'Go to the Space' : 'Back to spaces'}</Link>
          </Button>
        }
      />
    </div>
  )
}
