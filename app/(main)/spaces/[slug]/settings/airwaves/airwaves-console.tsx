'use client'

// Airwaves P1 — the Recordings library console body (ADR-608 §6). Owner view: upload a Recording (file →
// widened Loom → a recordings row), then manage the catalog (preview the player, set visibility, delete) and
// choose where each one plays on the Space itself. Member view (canEdit=false): browse the Recordings
// visible to them with the real player. All writes go through the gated slug-scoped actions; the client only
// reflects their results.

import { useRef, useState, useTransition, type ReactNode } from 'react'
import { Upload, Pencil, Trash2, Music, Video } from 'lucide-react'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { SectionHeader } from '@/components/ui/section-header'
import { RecordingBlockEmbed } from '@/components/airwaves/recording-block-embed'
import { RecordingAttachManager } from '@/components/airwaves/recording-attach-manager'
import type { AttachedRecordingRow } from '@/lib/airwaves/attach-actions'
import type { Recording, RecordingVisibility, Show } from '@/lib/airwaves/types'
import { RECORDING_VISIBILITIES } from '@/lib/airwaves/types'
import { RecordingDetailsForm } from './recording-details-form'
import { ShowManager } from './show-manager'
import { uploadRecordingFile } from '@/lib/airwaves/upload-recording'
import {
  setRecordingVisibilityAction,
  deleteRecordingAction,
} from './actions'
import { Button } from '@/components/ui/button'
import { SegmentedControl } from '@/components/ui/segmented-control'

const VISIBILITY_LABEL: Record<RecordingVisibility, string> = {
  public: 'Anyone',
  space: 'Members',
  private: 'Private',
}

export function AirwavesConsole({
  slug,
  spaceId,
  recordings: initial,
  spaceAttachments,
  canEdit,
  engagementByRecordingId,
  shows = [],
  coverUrlByShowId = {},
  feedBaseUrl = '',
}: {
  slug: string
  spaceId: string
  recordings: Recording[]
  spaceAttachments: AttachedRecordingRow[]
  canEdit: boolean
  /** Server-rendered ratings + discussion per Recording (Airwaves P2). Keyed by recording id; a
   *  recording added client-side in this session simply has none until the next refresh. */
  engagementByRecordingId?: Record<string, ReactNode>
  /** Airwaves P3 — the space's Shows (podcast feeds), for the owner-only Shows tab. */
  shows?: Show[]
  /** Resolved cover-art URL per Show id, for the Shows tab thumbnails. */
  coverUrlByShowId?: Record<string, string>
  /** Public podcast base for this space (`${SITE_URL}/podcasts/${slug}`); a feed is `${base}/${showSlug}/rss.xml`. */
  feedBaseUrl?: string
}) {
  const [recordings, setRecordings] = useState<Recording[]>(initial)
  const [error, setError] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [pending, startTransition] = useTransition()
  const fileRef = useRef<HTMLInputElement>(null)
  // Airwaves P3 — Recordings vs Shows. Only owners (canEdit) get the Shows tab; a browse-only member
  // stays on the flat Recordings view with no tab chrome.
  const [tab, setTab] = useState<'recordings' | 'shows'>('recordings')

  const [editing, setEditing] = useState<string | null>(null)
  // Counts saved edits per recording, so its player below reloads the new title, chapters and transcript.
  const [edits, setEdits] = useState<Record<string, number>>({})

  const upload = (file: File) => {
    setError(null)
    startTransition(async () => {
      // LIVE-2682: straight to storage, so a full-length recording is not refused at 4.5 MB.
      const res = await uploadRecordingFile(slug, file, title.trim() || undefined)
      if (res.ok) {
        setRecordings((prev) => [res.value, ...prev])
        setTitle('')
        if (fileRef.current) fileRef.current.value = ''
      } else {
        setError(res.error)
      }
    })
  }

  const setVisibility = (id: string, visibility: RecordingVisibility) => {
    setError(null)
    startTransition(async () => {
      const res = await setRecordingVisibilityAction(slug, id, visibility)
      if (res.ok) setRecordings((prev) => prev.map((r) => (r.id === id ? res.value : r)))
      else setError(res.error)
    })
  }

  const remove = (id: string) => {
    setError(null)
    startTransition(async () => {
      const res = await deleteRecordingAction(slug, id)
      if (res.ok) setRecordings((prev) => prev.filter((r) => r.id !== id))
      else setError(res.error)
    })
  }

  return (
    <div className="space-y-8">
      {canEdit && (
        <SegmentedControl
          label="Airwaves sections"
          value={tab}
          onChange={setTab}
          className="w-full"
          segments={[
            { value: 'recordings', label: 'Recordings', className: 'flex-1' },
            { value: 'shows', label: 'Shows', className: 'flex-1' },
          ]}
        />
      )}

      <div className={canEdit && tab !== 'recordings' ? 'hidden' : 'space-y-8'}>
      {canEdit && (
        <section className="space-y-3 rounded-card border border-border bg-surface p-5">
          <SectionHeader title="Add a recording" />
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="text-meta font-semibold text-muted">Title (optional)</span>
              <Input
                type="text"
                value={title}
                placeholder="Name this recording"
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <input
              ref={fileRef}
              type="file"
              accept="audio/*,video/*"
              disabled={pending}
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) upload(f)
              }}
              className="hidden"
            />
            <Button
              type="button"
              disabled={pending}
              onClick={() => fileRef.current?.click()}
            >
              <Upload className="h-4 w-4" aria-hidden />
              {pending ? 'Uploading' : 'Upload audio or video'}
            </Button>
            <p className="text-2xs text-muted">Audio or video, up to 500 MB. It lands in your Loom.</p>
          </div>
          {error && <p className="text-meta text-danger">{error}</p>}
        </section>
      )}

      <section className="space-y-4">
        <SectionHeader title={canEdit ? 'Your recordings' : 'Recordings'} count={recordings.length} />
        {recordings.length === 0 ? (
          <EmptyState
            icon={Music}
            title={canEdit ? 'No recordings yet' : 'Nothing here yet'}
            description={
              canEdit
                ? 'Upload your first audio or video, then drop it into any page, journey, or event.'
                : 'This space has not shared any recordings yet.'
            }
          />
        ) : (
          <ul className="space-y-5">
            {recordings.map((r) => (
              <li key={r.id} className="space-y-3 rounded-card border border-border bg-surface p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    {r.mediaKind === 'video' ? (
                      <Video className="h-4 w-4 shrink-0 text-primary-strong" aria-hidden />
                    ) : (
                      <Music className="h-4 w-4 shrink-0 text-primary-strong" aria-hidden />
                    )}
                    <span className="truncate text-body-sm font-bold text-text">{r.title}</span>
                  </div>
                  {canEdit && (
                    <div className="flex shrink-0 items-center gap-2">
                      <label className="sr-only" htmlFor={`vis-${r.id}`}>
                        Visibility
                      </label>
                      <Select
                        id={`vis-${r.id}`}
                        value={r.visibility}
                        disabled={pending}
                        onChange={(e) => setVisibility(r.id, e.target.value as RecordingVisibility)}
                        className="text-2xs"
                        wrapperClassName="inline-block w-max max-w-full"
                      >
                        {RECORDING_VISIBILITIES.map((v) => (
                          <option key={v} value={v}>
                            {VISIBILITY_LABEL[v]}
                          </option>
                        ))}
                      </Select>
                      <button
                        type="button"
                        aria-label={`Edit ${r.title}`}
                        aria-expanded={editing === r.id}
                        disabled={pending}
                        onClick={() => setEditing(editing === r.id ? null : r.id)}
                        className="rounded p-1 text-subtle hover:bg-surface-elevated hover:text-text disabled:opacity-40"
                      >
                        <Pencil className="h-4 w-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${r.title}`}
                        disabled={pending}
                        onClick={() => remove(r.id)}
                        className="rounded p-1 text-subtle hover:bg-danger-bg hover:text-danger disabled:opacity-40"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                  )}
                </div>
                {canEdit && editing === r.id && (
                  <RecordingDetailsForm
                    slug={slug}
                    recording={r}
                    onClose={() => setEditing(null)}
                    onSaved={(saved) => {
                      setRecordings((prev) => prev.map((x) => (x.id === saved.id ? saved : x)))
                      setEdits((prev) => ({ ...prev, [saved.id]: (prev[saved.id] ?? 0) + 1 }))
                      setEditing(null)
                    }}
                  />
                )}
                <RecordingBlockEmbed key={edits[r.id] ?? 0} recordingId={r.id} display="full" />
                {engagementByRecordingId?.[r.id]}
              </li>
            ))}
          </ul>
        )}
      </section>

      {canEdit && (
        <section className="space-y-3">
          <SectionHeader title="On your space page" />
          <p className="text-meta text-muted">
            Attach recordings to show them on this space. Attach one to a practice, journey, event, or product
            from that item&apos;s editor.
          </p>
          <RecordingAttachManager
            hostKind="space"
            hostId={spaceId}
            spaceSlug={slug}
            initial={spaceAttachments}
            heading="Recordings on this space"
          />
        </section>
      )}
      </div>

      {canEdit && (
        <div className={tab === 'shows' ? '' : 'hidden'}>
          <ShowManager
            slug={slug}
            shows={shows}
            recordings={recordings}
            coverUrlByShowId={coverUrlByShowId}
            feedBaseUrl={feedBaseUrl}
          />
        </div>
      )}
    </div>
  )
}
