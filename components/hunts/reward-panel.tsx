'use client'

// The player's rewards on the Trail page (FH-031U). The server sends each reward's title and where
// this run stands on it (lib/hunts/reward-list.ts). A tap posts to /api/hunts/rewards/grant, which
// reads the caller from the session and lets the database decide; this panel only shows the answer.
// On a Trail that ends at an Event the answer may be that the finale needs its own seat.
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Gift } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { RunReward } from '@/lib/hunts/reward-list'

const LINE: Record<Exclude<RunReward['state'], 'ready'>, string> = {
  held: 'Yours.',
  locked: 'Not unlocked yet.',
  none_left: 'None left.',
}

export function RewardPanel({ runId, rewards }: { runId: string; rewards: RunReward[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<{ key: string; message: string } | null>(null)
  if (rewards.length === 0) return null

  async function claim(rewardKey: string) {
    setBusy(rewardKey)
    setNote(null)
    try {
      const response = await fetch('/api/hunts/rewards/grant', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ runId, rewardKey }),
      })
      const body = (await response.json().catch(() => null)) as { ok?: boolean; message?: string } | null
      setNote({ key: rewardKey, message: body?.message ?? 'That did not go through. Try again in a moment.' })
      if (body?.ok) router.refresh()
    } catch {
      setNote({ key: rewardKey, message: 'That did not go through. Try again in a moment.' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <section aria-labelledby="trail-rewards" className="space-y-2 rounded-card border border-border bg-surface px-4 py-3">
      <h2 id="trail-rewards" className="flex items-center gap-2 text-body font-semibold text-text">
        <Gift className="h-4 w-4" aria-hidden />
        Rewards
      </h2>
      <ul className="space-y-2">
        {rewards.map((r) => (
          <li key={r.key} className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-body-sm font-semibold text-text">{r.title}</p>
              {r.state !== 'ready' ? <p className="text-body-sm text-muted">{LINE[r.state]}</p> : null}
              {note?.key === r.key ? <p role="status" className="text-body-sm text-muted">{note.message}</p> : null}
            </div>
            {r.state === 'ready' ? (
              <Button type="button" variant="secondary" size="md" disabled={busy !== null} onClick={() => claim(r.key)}>
                {busy === r.key ? 'Claiming' : `Claim ${r.title}`}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
