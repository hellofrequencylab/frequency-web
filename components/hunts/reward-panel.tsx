'use client'

// The player's rewards on the Trail page (FH-031U). The server sends each reward's title and where
// this run stands on it (lib/hunts/reward-list.ts). A tap posts to /api/hunts/rewards/grant, which
// reads the caller from the session and lets the database decide; this panel only shows the answer.
// On a Trail that ends at an Event the answer may be that the finale needs its own seat.
// A reward that names a stop which closed before this player confirmed it shows why, and no button.
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Gift } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { RunReward } from '@/lib/hunts/reward-list'

const LINE: Record<Exclude<RunReward['state'], 'ready'>, string> = {
  held: 'Yours. Show the code to the team when you collect it.',
  used: 'Collected.',
  lapsed: 'This one has expired.',
  locked: 'Not unlocked yet.',
  none_left: 'None left.',
  // The page sends the exact sentence as `note` (which stop closed); this is the line without one.
  out_of_reach: 'This reward cannot be unlocked for now.',
}

export function RewardPanel({ runId, rewards }: { runId: string; rewards: (RunReward & { note?: string })[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<{ key: string; message: string } | null>(null)
  const [code, setCode] = useState<{ key: string; token: string; svg: string } | null>(null)
  const [copied, setCopied] = useState(false)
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

  /** The one-use code the team scans or types at the station. It lasts ten minutes. */
  async function show(rewardKey: string, grantId: string) {
    setBusy(rewardKey)
    setNote(null)
    setCode(null)
    setCopied(false)
    try {
      const response = await fetch('/api/hunts/rewards/token', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ grantId }),
      })
      const body = (await response.json().catch(() => null)) as { ok?: boolean; token?: string; svg?: string } | null
      if (body?.ok && body.token && body.svg) setCode({ key: rewardKey, token: body.token, svg: body.svg })
      else {
        setNote({ key: rewardKey, message: 'This reward can no longer be collected.' })
        router.refresh()
      }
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
              {r.state !== 'ready' ? <p className="text-body-sm text-muted">{r.note ?? LINE[r.state]}</p> : null}
              {note?.key === r.key ? <p role="status" className="text-body-sm text-muted">{note.message}</p> : null}
            </div>
            {r.state === 'ready' ? (
              <Button type="button" variant="secondary" size="md" disabled={busy !== null} onClick={() => claim(r.key)}>
                {busy === r.key ? 'Claiming' : `Claim ${r.title}`}
              </Button>
            ) : null}
            {r.state === 'held' && r.grantId ? (
              <Button type="button" variant="secondary" size="md" disabled={busy !== null} onClick={() => show(r.key, r.grantId!)}>
                {code?.key === r.key ? 'Get a new code' : 'Show my code'}
              </Button>
            ) : null}
            {r.state === 'held' && code?.key === r.key ? (
              // KEEP bg-white: a code needs a light field to scan, whatever the theme.
              <div className="w-full space-y-2 rounded-card border border-border bg-white p-4 text-center">
                <div role="img" aria-label={`Code to collect ${r.title}`} className="mx-auto h-56 w-56 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: code.svg }} />
                <p className="text-body-sm text-muted">Good for ten minutes. If it will not scan, copy the code and send it to the team.</p>
                <Button type="button" variant="ghost" size="sm" onClick={() => void navigator.clipboard.writeText(code.token).then(() => setCopied(true), () => setCopied(false))}>
                  {copied ? 'Copied' : 'Copy the code'}
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
