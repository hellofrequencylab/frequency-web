'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Pencil, Archive, Check, X, Star, Search } from 'lucide-react'
import { updateCircle, archiveCircle, setCircleFeaturedAction } from '../actions'
import { isError, type ActionResult } from '@/lib/action-result'
import { InviteLinkButton } from './invite-link-button'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import { Field, Input, Textarea } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { Select } from '@/components/ui/select'
import { DataTable, type ColumnDef } from '@/components/admin/data-table'
import { StatusChip, type StatusTone } from '@/components/admin/status'
import { EmptyState } from '@/components/ui/empty-state'
import { DangerModal } from '@/components/admin/danger-modal'
import { ImageUpload } from '@/components/ui/image-upload'
import { StudioWindow } from '@/components/studio/studio-window'
import { circleCapCeiling } from '@/lib/circles/caps'
import type { CircleBase } from '@/lib/types/circle'

type CircleRow = CircleBase & {
  about: string | null
  type: string
  hub_id: string | null
  host_id: string | null
  space_id: string | null
  image_url: string | null
  city: string | null
  neighborhood: string | null
  resonance_public: boolean
  featured_at: string | null
  hub: { id: string; name: string } | null
  host: { id: string; display_name: string } | null
}

type HubOption  = { id: string; name: string }
type HostOption = { id: string; display_name: string }

const STATUSES = ['forming', 'active', 'paused', 'archived'] as const

const lbl    = 'block text-meta font-medium text-muted mb-1'

// The one status vocabulary (retired the local STATUS_COLOR dict, ADR-233 §4).
const STATUS_TONE: Record<string, StatusTone> = {
  forming: 'info',
  active: 'success',
  paused: 'warning',
  archived: 'neutral',
}

// Operator "Featured" star — optimistic toggle around setCircleFeaturedAction.
// Filled when the circle is featured; reverts on a failed write (mirrors the
// content suite's FeatureStar).
function FeatureStar({
  featured,
  act,
}: {
  featured: boolean
  act: (next: boolean) => Promise<ActionResult>
}) {
  const [optimistic, setOptimistic] = useState(featured)
  const [pending, start] = useTransition()
  const router = useRouter()

  function toggle() {
    const next = !optimistic
    setOptimistic(next)
    start(async () => {
      const r = await act(next)
      if (isError(r)) setOptimistic(!next)
      else router.refresh()
    })
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      title={optimistic ? 'Featured. Click to unfeature' : 'Not featured. Click to feature'}
      aria-pressed={optimistic}
      className={`rounded-md p-1 transition-colors disabled:opacity-50 ${
        optimistic ? 'text-signal hover:bg-surface-elevated' : 'text-subtle hover:bg-surface-elevated hover:text-text'
      }`}
    >
      <Star className={`h-4 w-4 ${optimistic ? 'fill-current' : ''}`} />
    </button>
  )
}

function CircleForm({
  initial,
  hubs,
  hosts,
  onSave,
  onCancel,
  isPending,
  error,
}: {
  initial?:  CircleRow
  hubs:      HubOption[]
  hosts:     HostOption[]
  onSave:    (fd: FormData) => void
  onCancel:  () => void
  isPending: boolean
  /** A failed save from the parent, shown above the actions so the operator sees it. */
  error?:    string | null
}) {
  const [name,   setName]   = useState(initial?.name ?? '')
  const [about,  setAbout]  = useState(initial?.about ?? '')
  const [type,   setType]   = useState(initial?.type ?? 'in-person')
  const [cap,    setCap]    = useState(String(initial?.member_cap ?? 12))
  const [hubId,  setHubId]  = useState(initial?.hub_id ?? '')
  const [hostId, setHostId] = useState(initial?.host_id ?? '')
  const [status, setStatus] = useState(initial?.status ?? 'forming')
  const [imageUrl, setImageUrl] = useState(initial?.image_url ?? '')
  const [city, setCity] = useState(initial?.city ?? '')
  const [neighborhood, setNeighborhood] = useState(initial?.neighborhood ?? '')
  const [resonancePublic, setResonancePublic] = useState(initial?.resonance_public ?? false)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const fd = new FormData()
    fd.set('name', name)
    fd.set('about', about)
    fd.set('type', type)
    fd.set('member_cap', cap)
    fd.set('hub_id', hubId)
    fd.set('host_id', hostId)
    fd.set('status', status)
    fd.set('image_url', imageUrl)
    fd.set('city', city)
    fd.set('neighborhood', neighborhood)
    if (resonancePublic) fd.set('resonance_public', 'on')
    else fd.set('resonance_public', 'off')
    onSave(fd)
  }

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field className="sm:col-span-2" label="Circle name *">
        <Input type="text" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Encinitas Morning Ride" required disabled={isPending} />
      </Field>

      <Field className="sm:col-span-2" label={<>About <span className="font-normal text-subtle">(optional)</span></>}>
        <Textarea value={about} onChange={e => setAbout(e.target.value)} placeholder="What is this circle about?" rows={2} disabled={isPending} className="resize-none" />
      </Field>

      <div>
        <label className={lbl} htmlFor={`circle-type-${initial?.id ?? 'new'}`}>Type</label>
        <Select
          id={`circle-type-${initial?.id ?? 'new'}`}
          value={type}
          onChange={e => setType(e.target.value)}
          disabled={isPending}
          options={[
            { value: 'in-person', label: 'In-person' },
            { value: 'online', label: 'Online' },
          ]}
        />
      </div>

      <Field label="Member cap">
        <Input type="number" min="1" max={circleCapCeiling(type)} value={cap} onChange={e => setCap(e.target.value)} required disabled={isPending} />
      </Field>

      {hubs.length > 0 && (
        <div>
          <label className={lbl} htmlFor={`circle-hub-${initial?.id ?? 'new'}`}>Hub</label>
          <Select id={`circle-hub-${initial?.id ?? 'new'}`} value={hubId} onChange={e => setHubId(e.target.value)} disabled={isPending} emptyLabel="- No hub -">
            {hubs.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
          </Select>
        </div>
      )}

      {hosts.length > 0 && (
        <div>
          <label className={lbl} htmlFor={`circle-host-${initial?.id ?? 'new'}`}>Host</label>
          <Select id={`circle-host-${initial?.id ?? 'new'}`} value={hostId} onChange={e => setHostId(e.target.value)} disabled={isPending} emptyLabel="- Assign later -">
            {hosts.map(h => <option key={h.id} value={h.id}>{h.display_name}</option>)}
          </Select>
        </div>
      )}

      <div>
        <label className={lbl} htmlFor={`circle-status-${initial?.id ?? 'new'}`}>Status</label>
        <Select id={`circle-status-${initial?.id ?? 'new'}`} value={status} onChange={e => setStatus(e.target.value)} disabled={isPending}>
          {STATUSES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
        </Select>
      </div>

      <div className="sm:col-span-2">
        <ImageUpload
          scopeKey={initial?.space_id ?? 'mine'}
          label="Cover image"
          value={imageUrl || null}
          onChange={(url) => setImageUrl(url ?? '')}
          folder="circle-covers"
          hint="Shown on the circle's card and header."
          disabled={isPending}
        />
      </div>

      <Field label={<>City <span className="font-normal text-subtle">(optional)</span></>}>
        <Input type="text" value={city} onChange={e => setCity(e.target.value)} placeholder="e.g. Encinitas" disabled={isPending} />
      </Field>

      <Field label={<>Neighborhood <span className="font-normal text-subtle">(optional)</span></>}>
        <Input type="text" value={neighborhood} onChange={e => setNeighborhood(e.target.value)} placeholder="e.g. Leucadia" disabled={isPending} />
      </Field>

      <div className="sm:col-span-2">
        <Checkbox
          label={<>Show this circle&apos;s resonance publicly</>}
          checked={resonancePublic}
          onChange={e => setResonancePublic(e.target.checked)}
          disabled={isPending}
        />
      </div>

      {error && (
        <p role="alert" className="text-meta text-danger sm:col-span-2">
          {error}
        </p>
      )}

      <div className="flex items-center gap-2 pt-1 sm:col-span-2">
        <Button type="submit" size="sm" disabled={!name.trim() || isPending}>
          <Check className="h-3.5 w-3.5" />
          {isPending ? 'Saving…' : initial ? 'Save changes' : 'Create circle'}
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={onCancel} disabled={isPending}>
          <X className="h-3.5 w-3.5" />
          Cancel
        </Button>
      </div>
    </form>
  )
}

export function CirclesClient({
  circles,
  hubs,
  hosts,
  initialEditId = null,
}: {
  circles: CircleRow[]
  hubs:    HubOption[]
  hosts:   HostOption[]
  /** Deep-link target (`?edit=<id>`) — opens that circle's editor on load, e.g.
   *  from the "Edit circle" button on the circle page. */
  initialEditId?: string | null
}) {
  // Only honor the deep-link when the circle is actually in this admin's list.
  const [editingId,  setEditingId]  = useState<string | null>(
    initialEditId && circles.some((c) => c.id === initialEditId) ? initialEditId : null,
  )
  const [confirmArchive, setConfirmArchive] = useState<CircleRow | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [isPending,  startTransition] = useTransition()
  const router = useRouter()

  // updateCircle / archiveCircle throw on failure — catch so a failed save doesn't
  // close the editor (or drop the archive) and leave the operator staring at a spinner.
  function handleUpdate(id: string, fd: FormData) {
    setError(null)
    startTransition(async () => {
      try {
        await updateCircle(id, fd)
        setEditingId(null)
        router.refresh()
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't save. Try again.")
      }
    })
  }

  function handleArchive(id: string) {
    setError(null)
    startTransition(async () => {
      try {
        await archiveCircle(id)
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't archive. Try again.")
      }
    })
  }

  // SRCH-003: every word must appear in the Circle's name, place, hub, host or type.
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const matches = (c: CircleRow) => {
    if (words.length === 0) return true
    const hay = [c.name, c.city, c.neighborhood, c.hub?.name, c.host?.display_name, c.type, c.status].filter(Boolean).join(' ').toLowerCase()
    return words.every((w) => hay.includes(w))
  }
  const active = circles.filter(c => c.status !== 'archived' && matches(c))
  const archived = circles.filter(c => c.status === 'archived' && matches(c))
  const editingCircle = editingId ? circles.find((c) => c.id === editingId) ?? null : null

  const columns: ColumnDef<CircleRow>[] = [
    {
      key: 'name',
      header: 'Circle',
      render: (c) => (
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-text">{c.name}</span>
          <StatusChip tone={STATUS_TONE[c.status] ?? 'info'} size="sm">
            <span className="capitalize">{c.status}</span>
          </StatusChip>
          <StatusChip tone="neutral" size="sm">{c.type}</StatusChip>
        </span>
      ),
    },
    {
      key: 'members',
      header: 'Members',
      type: 'number',
      render: (c) => <span className="tabular-nums">{c.member_count}/{c.member_cap}</span>,
    },
    { key: 'hub', header: 'Hub', render: (c) => c.hub?.name ?? <span className="text-subtle">—</span> },
    { key: 'host', header: 'Host', render: (c) => c.host?.display_name ?? <span className="text-subtle">—</span> },
  ]

  return (
    <div>
      {/* Archive failures (the editor is closed) surface here; save failures show in the form. */}
      {error && !editingCircle && (
        <p role="alert" className="mb-3 text-meta text-danger">
          {error}
        </p>
      )}
      <div className="relative mb-3 max-w-md">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
        <Input
          type="search"
          aria-label="Search Circles"
          placeholder="Search Circles by name, place, hub or host"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="!py-1.5 pl-8 pr-3"
        />
      </div>
      <DataTable
        caption="Circles"
        rows={active}
        getRowId={(c) => c.id}
        columns={columns}
        rowActions={(c) => (
          <div className="flex items-center gap-1">
            <FeatureStar
              featured={c.featured_at != null}
              act={(next) => setCircleFeaturedAction(c.id, next)}
            />
            <InviteLinkButton circleId={c.id} />
            <IconButton label="Edit" onClick={() => { setError(null); setEditingId(c.id) }}>
              <Pencil className="h-3.5 w-3.5" aria-hidden />
            </IconButton>
            <IconButton label="Archive" tone="warning" onClick={() => setConfirmArchive(c)} disabled={isPending}>
              <Archive className="h-3.5 w-3.5" aria-hidden />
            </IconButton>
          </div>
        )}
        empty={words.length > 0 ? (
          <EmptyState title="No Circles match" description={`Nothing matches “${query.trim()}”. Try a shorter name, the city, or the hub.`} />
        ) : (
          <EmptyState
            variant="first-use"
            title="No circles yet"
            description="Create a circle to give your people a place to gather. Each circle needs a hub to appear in the hierarchy."
          />
        )}
      />

      {archived.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer select-none text-meta font-medium text-subtle hover:text-muted">
            {archived.length} archived circle{archived.length > 1 ? 's' : ''}
          </summary>
          <div className="mt-2 space-y-2 opacity-60">
            {archived.map(circle => (
              <div key={circle.id} className="flex items-center gap-3 rounded-card border border-border px-4 py-3">
                <span className="flex-1 text-body-sm text-muted">{circle.name}</span>
                <span className="text-meta text-subtle">archived</span>
              </div>
            ))}
          </div>
        </details>
      )}

      {editingCircle && (
        <StudioWindow open onClose={() => { setError(null); setEditingId(null) }} eyebrow="Studio · Circle">
          <CircleForm
            initial={editingCircle}
            hubs={hubs}
            hosts={hosts}
            onSave={(fd) => handleUpdate(editingCircle.id, fd)}
            onCancel={() => { setError(null); setEditingId(null) }}
            isPending={isPending}
            error={error}
          />
        </StudioWindow>
      )}

      <DangerModal
        open={confirmArchive !== null}
        onClose={() => setConfirmArchive(null)}
        title="Archive this circle?"
        body={
          <>
            Archiving <span className="font-semibold text-text">{confirmArchive?.name}</span> hides it from members. You can still find it in the archived list.
          </>
        }
        confirmLabel="Archive circle"
        onConfirm={() => {
          if (confirmArchive) handleArchive(confirmArchive.id)
        }}
      />
    </div>
  )
}
