'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Switch } from '@/components/ui/switch'
import { isError } from '@/lib/action-result'
import type { ProjectVisibility } from '@/lib/calendar/project-privacy'
import { setProjectVisibility } from '../../calendar/project-deal-actions'

// THE PRIVATE SWITCH (Projects redesign build brief, step 6). One row in Project settings: on, only the
// owner, the people on the project and Space Admins see it, to-dos and talk included. It is drawn only
// for someone who may flip it (a Space Admin or the owner); nobody ever sees it greyed out. The flip
// shows at once and steps back with a plain line when the server refuses.

export function ProjectPrivacy({ slug, planId, visibility }: { slug: string; planId: string; visibility: ProjectVisibility }) {
  const router = useRouter()
  const [isPrivate, setIsPrivate] = useState(visibility === 'private')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const flip = (next: boolean) => {
    const before = isPrivate
    setIsPrivate(next)
    setError(null)
    start(async () => {
      const res = await setProjectVisibility(slug, planId, next)
      if (isError(res)) {
        setIsPrivate(before)
        setError(res.error)
        return
      }
      router.refresh()
    })
  }

  return (
    <div className="rounded-control border border-border px-3 py-2" data-project-privacy={isPrivate ? 'private' : 'team'}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p id="project-privacy-label" className="text-body-sm font-semibold text-text">
            Private project
          </p>
          <p className="text-meta text-subtle">
            {isPrivate
              ? 'Only the owner, the people on it and Space Admins see this project and its to-dos.'
              : 'The whole team sees this project. Turn this on to keep it to the people on it.'}
          </p>
        </div>
        <Switch checked={isPrivate} onCheckedChange={flip} pending={pending} aria-labelledby="project-privacy-label" />
      </div>
      {error && (
        <p role="alert" className="mt-2 text-meta text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
