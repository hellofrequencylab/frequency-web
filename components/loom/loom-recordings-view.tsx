'use client'

// The Loom picker's Recordings tab (LIVE-2683): Airwaves in every Loom. Upload an audio or video file
// (straight to storage, so a full-length recording is fine, LIVE-2682) and see every Recording in this
// scope. A picker opened for audio or video (`pickable`) picks one like an image; anywhere else a
// Recording offers "Copy link", the address a website button or a product download can point at.
// Loaded lazily by the picker, so no image picker pays for it until the tab opens.

import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { Upload, Loader2, Music, Video, Link2, Check } from 'lucide-react'
import { loomRecordings, type LoomRecording, type LoomRecordingsResult } from '@/lib/loom/recordings-actions'
import { uploadRecordingFile } from '@/lib/airwaves/upload-recording'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

function duration(seconds: number | null): string | null {
  if (!seconds || seconds <= 0) return null
  const m = Math.floor(seconds / 60)
  const s = Math.round(seconds % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export default function LoomRecordingsView({
  scope,
  pickable,
  onPick,
}: {
  /** The picker's current scope key ('mine', or a Space id or slug). */
  scope: string
  /** True when the surface that opened the picker takes audio or video. */
  pickable: boolean
  onPick: (rec: LoomRecording) => void
}) {
  const [data, setData] = useState<LoomRecordingsResult | null>(null)
  const [loading, startLoad] = useTransition()
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const load = useCallback(() => {
    startLoad(async () => {
      setData(await loomRecordings(scope))
    })
  }, [scope])

  useEffect(() => {
    load()
  }, [load])

  async function upload(files: File[]) {
    const file = files.find((f) => f.type.startsWith('audio/') || f.type.startsWith('video/'))
    if (!file) {
      if (files.length) setError('Recordings take an audio or video file (MP3, M4A, WAV, MP4, MOV).')
      return
    }
    const target = data?.uploadSpaceId
    if (!target) {
      setError('Recordings live in a Space. Open the Loom from a Space you run to add one.')
      return
    }
    setError(null)
    setUploading(true)
    try {
      const res = await uploadRecordingFile(target, file)
      if (!res.ok) setError(res.error)
      else load()
    } catch {
      setError('That upload did not go through. Try again in a moment.')
    } finally {
      setUploading(false)
    }
  }

  async function copy(rec: LoomRecording) {
    try {
      await navigator.clipboard.writeText(rec.url)
      setCopied(rec.id)
      setTimeout(() => setCopied((c) => (c === rec.id ? null : c)), 2000)
    } catch {
      setError('Could not copy. Open the recording and copy its address instead.')
    }
  }

  const list = data?.recordings ?? []

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="border-b border-border p-3">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            void upload(Array.from(e.dataTransfer.files))
          }}
          className="flex items-center justify-center gap-2 rounded-card border border-dashed border-border px-4 py-3 text-body-sm text-muted"
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          <span>
            {uploading ? 'Uploading your recording…' : 'Drag audio or video here, or '}
            {!uploading && (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="font-semibold text-primary-strong underline-offset-2 hover:underline"
              >
                upload a recording
              </button>
            )}
          </span>
          <input
            ref={fileRef}
            type="file"
            accept="audio/*,video/*"
            className="hidden"
            onChange={(e) => {
              void upload(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
        </div>
        <p className="mt-2 text-2xs text-muted">
          Up to 500 MB.{data?.uploadSpaceName ? ` Saves to ${data.uploadSpaceName}'s Airwaves.` : ''}
          {pickable ? '' : ' Copy a link to use it on a button or as a product download.'}
        </p>
        {error && <p className="mt-2 text-2xs text-danger">{error}</p>}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3" data-loom-recordings>
        {loading && !data ? (
          <div aria-busy="true" className="space-y-2">
            <p className="sr-only" role="status">Loading recordings</p>
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-control" />
            ))}
          </div>
        ) : list.length === 0 ? (
          <p className="py-10 text-center text-body-sm text-subtle">No recordings here yet. Upload one above.</p>
        ) : (
          <ul className="space-y-2">
            {list.map((rec) => {
              const Icon = rec.mediaKind === 'video' ? Video : Music
              const len = duration(rec.durationSeconds)
              return (
                <li key={rec.id} className="flex items-center gap-3 rounded-control border border-border bg-surface px-3 py-2">
                  <Icon className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body-sm font-medium text-text">{rec.title}</p>
                    <p className="truncate text-2xs text-muted">
                      {[rec.mediaKind === 'video' ? 'Video' : 'Audio', len, rec.spaceName].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => void copy(rec)}>
                    {copied === rec.id ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Link2 className="h-3.5 w-3.5" aria-hidden />}
                    {copied === rec.id ? 'Copied' : 'Copy link'}
                  </Button>
                  {pickable && (
                    <Button type="button" size="sm" onClick={() => onPick(rec)}>
                      Use
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
