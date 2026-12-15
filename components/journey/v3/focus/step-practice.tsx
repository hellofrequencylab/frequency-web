'use client'
// Not a browse card: the practice block inside one Focus step (design part PracticeCard).

// The practice on a Focus step (JRN-038, design part PracticeCard): one ring, one button.
//
//   • Ready   → the ring shows how much of today's sit is banked (0 on a fresh day), the orb names the
//               length, and the button starts the timer. A banked partial says "Continue".
//   • Logged  → the ring is full, the orb holds a tick, and the line says what it paid.
//
// The timer itself runs in the On Air timer (useMindless): that is the only path that can log a timed
// practice, because the server derives the time from its own session row (SCAN-723) and refuses a
// one-tap log on a timer practice. So a timer practice never offers "Log it"; a Log it practice (an
// action, a reflection) logs from the orb with one tap. The orb is still here, and only breathes in the
// timer, where the time is really running.

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { FqIcon } from '@/components/frequency/icon'
import { useMindless } from '@/components/on-air/mindless'
import { logPracticeAction } from '@/app/(main)/practices/actions'
import { isError } from '@/lib/action-result'
import type { PartialToday } from '@/lib/practices'

/** What the card needs to know about the practice behind the step (read on the server). */
export interface FocusPracticeMeta {
  /** The authored length, in minutes, or null when the practice has none. */
  minutes: number | null
  /** The library cadence ("daily", "weekly"…), shown beside "Practice". */
  cadence: string | null
  /** What one log pays (practiceZapValue: the cadence override, else the weight class). */
  zaps: number
  /** One line on how to do it. */
  summary: string | null
}

/** Opens the On Air timer on this practice, resuming a banked partial when there is one. */
export function usePracticeTimer(practiceId: string | undefined, partial: PartialToday | null, warmupMessage?: string | null) {
  const mindless = useMindless()
  return () => {
    if (!practiceId) return
    const resume = partial ? { resumeFromSec: partial.bankedSec, secondsTarget: partial.targetSec } : {}
    mindless.open({ practiceId, autoStart: true, ...resume, ...(warmupMessage ? { warmupMessage } : {}) })
  }
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.max(0, Math.round(sec % 60))).padStart(2, '0')}`

const cadenceWord = (c: string | null) => (c ? c.replace(/[-_]/g, ' ').toLowerCase() : null)

export function PracticeCard({
  practiceId,
  usesTimer,
  meta,
  logged,
  partial,
  warmupMessage,
  onLogged,
  onSkip,
}: {
  practiceId: string
  usesTimer: boolean
  meta: FocusPracticeMeta | null
  logged: boolean
  partial: PartialToday | null
  warmupMessage?: string | null
  onLogged: (practiceId: string) => void
  /** Skip the practice: the step is marked done in one tap, unlogged (owner 2026-12-15: practices can be skipped and not logged). The done bar still offers Log it. */
  onSkip?: () => void
}) {
  const router = useRouter()
  const openTimer = usePracticeTimer(practiceId, partial, warmupMessage)
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const totalSec = partial?.targetSec ?? (meta?.minutes ? meta.minutes * 60 : null)
  const leftSec = partial && totalSec ? Math.max(0, totalSec - partial.bankedSec) : totalSec
  const progress = logged ? 1 : partial && totalSec ? Math.min(1, partial.bankedSec / totalSec) : 0
  const kicker = ['Practice', cadenceWord(meta?.cadence ?? null), meta?.zaps ? `⚡ ${meta.zaps}` : null].filter(Boolean).join(' · ')

  function logIt() {
    start(async () => {
      const res = await logPracticeAction(practiceId)
      if (isError(res)) {
        setError(res.error)
        return
      }
      setError(null)
      onLogged(practiceId)
      router.refresh()
    })
  }

  if (logged) {
    return (
      <section className="jy-practice" data-practice="logged">
        <div className="jy-ring" style={{ ['--p' as string]: 1 }}>
          <span className="jy-timer" role="img" aria-label="Logged">
            <span className="tm">
              <FqIcon name="check" className="size-10" />
            </span>
            <small>Logged</small>
          </span>
        </div>
        <div className="c">
          <span className="k">{kicker}</span>
          <p>{meta?.zaps ? `Logged for today. ⚡ ${meta.zaps} added.` : 'Logged for today.'}</p>
        </div>
      </section>
    )
  }

  return (
    <section className="jy-practice" data-practice="ready">
      <div className="jy-ring" style={{ ['--p' as string]: progress }}>
        {usesTimer ? (
          <button type="button" className="jy-timer" onClick={openTimer} aria-label={partial ? 'Continue the timer' : 'Start the timer'}>
            <span className="tm">{leftSec ? clock(leftSec) : <FqIcon name="breath" className="size-10" />}</span>
            <small>{partial ? 'Continue' : 'Start'}</small>
          </button>
        ) : (
          <button type="button" className="jy-timer" onClick={logIt} disabled={pending}>
            <span className="tm">
              <FqIcon name="check" className="size-10" />
            </span>
            <small>{pending ? 'Saving' : 'Log it'}</small>
          </button>
        )}
      </div>
      <div className="c">
        <span className="k">{kicker}</span>
        <p>
          {meta?.summary ??
            (usesTimer ? 'Start the timer when you are ready. It logs itself when the time is up.' : 'Do it in your own time, then log it here.')}
        </p>
        {usesTimer && partial && (
          <p className="t2">{`${clock(partial.bankedSec)} banked today. The timer picks up where you stopped.`}</p>
        )}
        {onSkip && (
          <button type="button" className="btn txt" onClick={onSkip}>
            Skip the practice for now
          </button>
        )}
        {error && (
          <p role="alert" className="t2">
            {error}
          </p>
        )}
      </div>
    </section>
  )
}
