'use client'

// Airwaves P1 — the `recording` entity-block's CLIENT ISLAND (ADR-608 §6a). The server renderer
// (content-block-view) is presentational + sync, so it mounts this thin wrapper the same way the `embed`
// block mounts an <iframe>. This island hydrates by calling the GATED resolve route
// (/api/airwaves/recordings/<id>), which applies canViewRecording server-side: an un-entitled viewer gets
// a locked card, never a playable src. Fail-safe: an empty id shows the editor's "pick a recording" hint;
// an id that does not resolve for this viewer shows "not available right now" with a way to ask again.

import { useEffect, useState } from 'react'
import { Lock, Radio } from 'lucide-react'
import { AirwavesPlayer, type PlayerRecording } from '@/components/airwaves/player'

type Resolution =
  | { status: 'ok'; recording: PlayerRecording }
  | { status: 'locked'; title: string; mediaKind: 'audio' | 'video'; reason?: 'access' }
  | { status: 'missing' }

export interface RecordingBlockEmbedProps {
  recordingId: string
  display?: 'full' | 'compact'
  autoplay?: boolean
  showTranscript?: boolean
}

export function RecordingBlockEmbed({
  recordingId,
  display = 'full',
  autoplay = false,
  showTranscript = true,
}: RecordingBlockEmbedProps) {
  const [state, setState] = useState<Resolution | { status: 'loading' }>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const id = (recordingId ?? '').trim()
    if (!id) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset to the empty state when the id clears
      setState({ status: 'missing' })
      return
    }
    let live = true
    setState({ status: 'loading' })
    fetch(`/api/airwaves/recordings/${encodeURIComponent(id)}`, { headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? (r.json() as Promise<Resolution>) : Promise.reject(new Error('bad response'))))
      .then((res) => {
        if (live) setState(res)
      })
      .catch(() => {
        if (live) setState({ status: 'missing' })
      })
    return () => {
      live = false
    }
  }, [recordingId, attempt])

  const wrap = display === 'compact' ? 'mx-auto max-w-md' : 'w-full'

  if (state.status === 'loading') {
    return (
      <div className={`${wrap} animate-pulse rounded-card border border-border bg-surface p-6`} role="status" aria-label="Loading recording">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-pill bg-surface-elevated" />
          <div className="h-3 w-40 rounded bg-surface-elevated" />
        </div>
      </div>
    )
  }

  if (state.status === 'locked') {
    return (
      <div className={`${wrap} rounded-card border border-border bg-surface p-6 text-center`}>
        <Lock className="mx-auto mb-2 h-5 w-5 text-subtle" aria-hidden />
        <p className="text-body-sm font-semibold text-text">{state.title}</p>
        <p className="mt-1 text-meta text-muted">
          {state.reason === 'access'
            ? 'This recording needs access you do not have right now.'
            : state.mediaKind === 'video' ? 'Join this space to watch.' : 'Join this space to listen.'}
        </p>
      </div>
    )
  }

  if (state.status === 'missing') {
    // Two different things read as missing. A block with no id is an editor that has not picked yet.
    // A block WITH an id is a recording this viewer cannot reach right now: withdrawn, unpublished,
    // in a show that is not live, or a request that failed. A visitor is told that, and can ask again.
    const picked = (recordingId ?? '').trim() !== ''
    return (
      <div className={`${wrap} rounded-card border border-dashed border-border bg-surface p-6 text-center`}>
        <Radio className="mx-auto mb-2 h-5 w-5 text-subtle" aria-hidden />
        {picked ? (
          <>
            <p className="text-meta text-muted" role="status">This recording is not available right now.</p>
            <button type="button" className="mt-2 text-meta font-semibold text-primary underline" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          </>
        ) : (
          <p className="text-meta text-muted">Pick a recording to play it here.</p>
        )}
      </div>
    )
  }

  const recording = showTranscript ? state.recording : { ...state.recording, transcript: undefined }
  return (
    <div className={wrap}>
      <AirwavesPlayer {...recording} autoPlay={autoplay} />
    </div>
  )
}
