'use client'

import { Button } from '@/components/ui/button'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Trophy } from 'lucide-react'
import { endSeasonAction } from './season-actions'
import { isError } from '@/lib/action-result'

interface SeasonInfo {
  name: string
  season_number: number
}

// Shows the current season; janitors can end it (and open the next).
export function SeasonControl({
  season,
  isJanitor,
}: {
  season: SeasonInfo | null
  isJanitor: boolean
}) {
  const [pending, start] = useTransition()
  const [err, setErr] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const router = useRouter()

  return (
    <div className="rounded-card border border-border bg-surface lift-1 p-4 mb-8">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-warning" />
          <div>
            <p className="text-body-sm font-bold text-text">
              Current season
            </p>
            <p className="text-body-sm font-medium text-text">
              {season ? `${season.name} (#${season.season_number})` : 'No active season'}
            </p>
          </div>
        </div>

        {isJanitor &&
          (confirming ? (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-meta text-muted">End the season for everyone?</span>
              <Button
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await endSeasonAction()
                    if (isError(r)) setErr(r.error)
                    else {
                      setConfirming(false)
                      router.refresh()
                    }
                  })
                }
                variant="danger" size="sm"
              >
                {pending ? 'Ending…' : 'Confirm end'}
              </Button>
              <Button
                onClick={() => setConfirming(false)}
                variant="secondary" size="sm"
              >
                Cancel
              </Button>
            </div>
          ) : (
            <Button
              onClick={() => setConfirming(true)}
              variant="dangerOutline" size="sm"
            >
              End season &amp; start next
            </Button>
          ))}
      </div>
      {err && <p className="mt-2 text-meta text-danger">{err}</p>}
      <p className="mt-2 text-meta text-subtle">
        Ending a season mints trophies, converts each member&rsquo;s season Zaps to Gems,
        resets ranks / streaks / challenges, and opens the next season.
      </p>
    </div>
  )
}
