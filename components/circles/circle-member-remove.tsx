'use client'

import { askConfirm } from '@/lib/ui/ask'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { buttonClasses } from '@/components/ui/button'
import { readmitCircleMember, removeCircleMember } from '@/app/(main)/circles/[slug]/(circle)/members/actions'

// Remove someone from a circle, ON THEIR ROW of the Members tab, beside the role picker.
//
// An affordance only. removeCircleMember re-resolves circle.moderate (and circle.manageRoles for an
// Admin or a Moderator) on every call and the database refuses every way back in, so nothing here is
// trusted. The confirm is a window.confirm for the reason CircleMemberMenu gives: one question on a
// row of controls does not need a dialog.

export function CircleMemberRemove({
  circleId,
  profileId,
  personName,
}: {
  circleId: string
  profileId: string
  personName: string
}) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  async function remove() {
    if (!(await askConfirm(`Remove ${personName} from this circle? They lose its posts, chat and members-only gatherings, and their invite links stop working. They cannot join again until you let them back in.`))) return
    setError(null)
    startTransition(async () => {
      const result = await removeCircleMember(circleId, profileId)
      if ('error' in result) setError(result.error)
      else router.refresh()
    })
  }

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={remove}
        aria-busy={pending || undefined}
        aria-label={`Remove ${personName} from this circle`}
        className={buttonClasses('ghost', 'sm', pending ? 'dimmed' : undefined)}
      >
        Remove
      </button>
      {error && (
        <p role="status" className="text-meta text-danger">
          {error}
        </p>
      )}
    </div>
  )
}

/** The people this circle removed, each with the one way to undo it. */
export function CircleRemovedList({
  circleId,
  people,
}: {
  circleId: string
  people: Array<{ profileId: string; name: string }>
}) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  if (people.length === 0) return null

  async function letBackIn(profileId: string, name: string) {
    if (!(await askConfirm(`Let ${name} back in? They can join again with a link or the Join button. Nobody is added for them.`))) return
    setError(null)
    startTransition(async () => {
      const result = await readmitCircleMember(circleId, profileId)
      if ('error' in result) setError(result.error)
      else router.refresh()
    })
  }

  return (
    <div className="stack fqc-sec">
      <h2 className="h2">Removed from this circle</h2>
      <p className="t2">They cannot join again, by link or otherwise, until someone running the circle lets them back in.</p>
      <ul className="stack">
        {people.map((p) => (
          <li key={p.profileId} className="flex items-center justify-between gap-3">
            <span className="t1">{p.name}</span>
            <button
              type="button"
              disabled={pending}
              onClick={() => letBackIn(p.profileId, p.name)}
              className={buttonClasses('ghost', 'sm')}
            >
              Let back in
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="status" className="text-meta text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
