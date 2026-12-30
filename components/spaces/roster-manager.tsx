'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { Loader2, Trash2, UserMinus, UserCheck } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { Select } from '@/components/ui/select'
import { getInitials } from '@/lib/utils'
import { avatarSrc, avatarFocusStyle } from '@/lib/images/avatar-focus'
import { fail, isError } from '@/lib/action-result'
import { getTeamHandover, type TeamHandover } from '@/lib/spaces/roster-handover-actions'
import {
  setMemberRole,
  removeMember,
  suspendMember,
  reactivateMember,
  bulkRosterOp,
} from '@/lib/spaces/roster-actions'
import type { SpaceRole, SpaceMemberStatus } from '@/lib/spaces/membership'
import { cn } from '@/lib/utils'
import { IconButton } from '@/components/ui/icon-button'

// ROSTER MANAGER (client) — the People module's roster table (Entity Management Overhaul EM2-2). The
// owner / admin manages who is on a Space here: per-member ROLE assignment along the per-Space ladder
// (Member / Editor / Moderator / Admin), REMOVE, SUSPEND / REACTIVATE, and the BULK ops (multi-select
// role change / remove / suspend / reactivate). Every mutation is a canManageMembers-gated server
// action (re-checked server-side, lib/spaces/roster.ts); this surface is convenience, not the gate.
//
// The Space OWNER row is shown for context but is never selectable or editable (the owner is
// all-powerful on their own Space and holds no member row; the server rejects acting on them too). A
// SUSPENDED member is dimmed and tagged, with Reactivate in place of Suspend. Plain labels, the
// space-role nouns, no em/en dashes (CONTENT-VOICE §10).

export interface RosterRow {
  profileId: string
  handle: string
  displayName: string
  avatarUrl: string | null
  /** The owner reports 'Owner'; a member reports their ladder role. */
  isOwner: boolean
  role: SpaceRole
  status: SpaceMemberStatus
}

// The assignable rungs, member-facing nouns (the ladder, lib/spaces/membership.ts). 'viewer' reads as
// "Collaborator" (build brief 2026-12-15, step 6): on the projects they are added to, nothing else.
const ROLE_OPTIONS: { value: SpaceRole; label: string }[] = [
  { value: 'viewer', label: 'Collaborator' },
  { value: 'editor', label: 'Editor' },
  { value: 'moderator', label: 'Moderator' },
  { value: 'admin', label: 'Admin' },
]

const ROLE_LABEL: Record<SpaceRole, string> = {
  viewer: 'Collaborator',
  editor: 'Editor',
  moderator: 'Moderator',
  admin: 'Admin',
}

function Avatar({ row }: { row: RosterRow }) {
  if (row.avatarUrl) {
    return (
      <Image
        src={avatarSrc(row.avatarUrl)}
        alt=""
        width={36}
        height={36}
        style={avatarFocusStyle(row.avatarUrl)}
        className="h-9 w-9 shrink-0 rounded-pill object-cover"
        aria-hidden
      />
    )
  }
  return (
    <span
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-pill bg-primary-bg text-body-sm font-semibold text-primary-strong select-none"
      aria-hidden
    >
      {getInitials(row.displayName)}
    </span>
  )
}

/** The reply never came, so the change may or may not have landed. */
const lost = () => fail('We could not confirm that change. Refresh the team before trying again.')

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** What the people under review still hold, read when the dialog opens. A count that cannot be read says so. */
function Handover({ spaceId, ids }: { spaceId: string; ids: string[] }) {
  const [held, setHeld] = useState<TeamHandover | 'checking' | 'unknown'>('checking')
  const key = ids.join(' ')
  useEffect(() => {
    let live = true
    getTeamHandover(spaceId, key.split(' ')).then(
      (r) => { if (live) setHeld(isError(r) ? 'unknown' : r.data) },
      () => { if (live) setHeld('unknown') },
    )
    return () => { live = false }
  }, [spaceId, key])
  if (held === 'checking') return <p role="status" className="text-muted">Checking their to-dos and bookings.</p>
  if (held === 'unknown' || held.openTodos === null || held.upcomingBookings === null) {
    return <p role="status" className="text-warning">We could not count their to-dos and bookings. Check both before you continue.</p>
  }
  const link = 'font-medium text-primary-strong underline-offset-2 hover:underline'
  const base = `/spaces/${held.slug}/settings`
  return (
    <div role="status" className="space-y-2">
      {held.openTodos + held.upcomingBookings === 0 ? <p>No open to-dos or hosted bookings to hand over.</p> : (
        <ul className="list-disc space-y-1 pl-5">
          {held.openTodos > 0 && <li><Link className={link} href={`${base}/todos`}>{many(held.openTodos, 'open to-do')}</Link> will stay in their name. Give each one to someone else.</li>}
          {held.upcomingBookings > 0 && <li><Link className={link} href={`${base}/offerings?tab=bookings`}>{many(held.upcomingBookings, 'upcoming booking')}</Link> will stay booked with them. Move or cancel each one.</li>}
        </ul>
      )}
      {held.calendarLink !== false && <p>If they saved the team’s private calendar link, it keeps working. Make a new one in <Link className={link} href={`${base}/calendar`}>Calendar settings</Link>.</p>}
    </div>
  )
}

export function RosterManager({
  spaceId,
  rows,
}: {
  spaceId: string
  rows: RosterRow[]
}) {
  const router = useRouter()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkRole, setBulkRole] = useState<SpaceRole>('editor')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // The profile id currently mid-write (disables that row's controls); null when idle.
  const [busyId, setBusyId] = useState<string | null>(null)
  const [rowPending, startRow] = useTransition()
  const [bulkPending, startBulk] = useTransition()

  const [review, setReview] = useState<{ kind: 'remove' | 'suspend'; ids: string[]; bulk?: boolean } | null>(null)
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const visible = useMemo(() => query ? rows.filter((row) => {
    const role = row.isOwner ? 'Owner' : ROLE_LABEL[row.role]
    return [row.displayName, row.handle ? `@${row.handle}` : '', role, row.status].some(value => value.toLowerCase().includes(query))
  }) : rows, [rows, query])
  // Even if the roster refreshes mid-selection, never send hidden rows to a bulk action.
  const selectableIds = visible.filter((r) => !r.isOwner).map((r) => r.profileId)
  const selectedIds = selectableIds.filter(id => selected.has(id))
  const allSelected = selectableIds.length > 0 && selectableIds.every((id) => selected.has(id))

  function toggle(profileId: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(profileId)) next.delete(profileId)
      else next.add(profileId)
      return next
    })
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(selectableIds))
  }

  function reset(msg?: string) {
    setError(null)
    setNotice(msg ?? null)
    router.refresh()
  }

  function onRole(profileId: string, role: SpaceRole) {
    setError(null)
    setNotice(null)
    setBusyId(profileId)
    startRow(async () => {
      const result = await setMemberRole(spaceId, profileId, role).catch(lost)
      setBusyId(null)
      if (isError(result)) {
        setError(result.error)
        return
      }
      reset('Role updated.')
    })
  }

  function onRowAction(
    profileId: string,
    action: typeof removeMember | typeof suspendMember | typeof reactivateMember,
    successMsg: string,
  ) {
    setError(null)
    setNotice(null)
    setBusyId(profileId)
    startRow(async () => {
      const result = await action(spaceId, profileId).catch(lost)
      setBusyId(null)
      if (isError(result)) {
        setError(result.error)
        return
      }
      setSelected((prev) => {
        const next = new Set(prev)
        next.delete(profileId)
        return next
      })
      reset(successMsg)
    })
  }

  function onBulk(op: Parameters<typeof bulkRosterOp>[2], label: string) {
    setError(null)
    setNotice(null)
    const ids = selectedIds
    if (ids.length === 0) {
      setError('Select at least one member first.')
      return
    }
    startBulk(async () => {
      const result = await bulkRosterOp(spaceId, ids, op).catch(lost)
      if (isError(result)) {
        setError(result.error)
        return
      }
      const { changed, skipped } = result.data
      setSelected(new Set())
      reset(
        skipped > 0
          ? `${label}: ${changed} updated, ${skipped} skipped.`
          : `${label}: ${changed} updated.`,
      )
    })
  }

  const anyPending = rowPending || bulkPending

  return (
    <div className="space-y-4">
      {review && <Dialog open onClose={() => setReview(null)} ariaLabelledBy="team-access-review" className="max-w-md">
        <div className="space-y-4 rounded-card bg-surface p-5 text-body-sm text-text">
          <h2 id="team-access-review" className="text-body font-bold">{review.kind === 'remove' ? 'Remove from the team?' : 'Suspend team access?'}</h2>
          <ul className="max-h-40 overflow-auto break-words">{rows.filter(row => review.ids.includes(row.profileId)).map(row =>
            <li key={row.profileId}>{row.displayName} · {ROLE_LABEL[row.role]}</li>)}</ul>
          <p>{review.kind === 'remove' ? 'They will need a new invitation to return.' : 'You can reactivate their access later.'}</p>
          <Handover spaceId={spaceId} ids={review.ids} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => setReview(null)}>Keep access</Button>
            <Button type="button" disabled={anyPending} onClick={() => {
              setReview(null)
              if (review.ids.some(id => !selectableIds.includes(id)) || (review.bulk && selectedIds.length !== review.ids.length)) {
                setError('The team changed. Review the selection again.')
                return
              }
              if (review.bulk) onBulk({ kind: review.kind }, review.kind === 'remove' ? 'Remove' : 'Suspend')
              else if (review.kind === 'remove') onRowAction(review.ids[0], removeMember, 'Member removed.')
              else onRowAction(review.ids[0], suspendMember, 'Member suspended.')
            }}>{review.kind === 'remove' ? 'Confirm removal' : 'Confirm suspension'}</Button>
          </div>
        </div>
      </Dialog>}
      {(rows.length > 1 || search) && (
        <div className="space-y-1">
          <Input
            type="search"
            aria-label="Search team"
            placeholder="Search name, handle, role or status"
            value={search}
            disabled={anyPending}
            onChange={(event) => {
              setSearch(event.currentTarget.value)
              setSelected(new Set())
            }}
          />
          <p className="text-meta text-muted" role="status">
            {query && (visible.length ? `${visible.length} of ${rows.length} shown` : 'No teammates match your search.')}
          </p>
        </div>
      )}
      {/* Bulk action bar — appears once members are selected. */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-card border border-border bg-surface-elevated p-3 lift-1">
          <span className="text-body-sm font-medium text-text">
            {selectedIds.length} selected
          </span>
          <div className="flex items-center gap-2">
            <Select
              value={bulkRole}
              onChange={(e) => setBulkRole(e.target.value as SpaceRole)}
              disabled={bulkPending}
              aria-label="Role to assign in bulk"
              options={ROLE_OPTIONS}
              wrapperClassName="inline-block w-max max-w-full"
              className="text-meta"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={bulkPending}
              onClick={() => onBulk({ kind: 'role', role: bulkRole }, 'Role change')}
            >
              Set role
            </Button>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={bulkPending}
            onClick={() => setReview({ kind: 'suspend', ids: selectedIds, bulk: true })}
          >
            <UserMinus className="h-3.5 w-3.5" aria-hidden /> Suspend
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={bulkPending}
            onClick={() => onBulk({ kind: 'reactivate' }, 'Reactivate')}
          >
            <UserCheck className="h-3.5 w-3.5" aria-hidden /> Reactivate
          </Button>
          <Button
            type="button"
            variant="dangerOutline"
            size="sm"
            disabled={bulkPending}
            onClick={() => setReview({ kind: 'remove', ids: selectedIds, bulk: true })}
          >
            {bulkPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : (
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            )}{' '}
            Remove
          </Button>
        </div>
      )}

      {error && (
        <p className="rounded-card bg-danger-bg px-3 py-2 text-body-sm font-medium text-danger" role="alert">
          {error}
        </p>
      )}
      {notice && !error && (
        <p className="text-body-sm font-medium text-success" role="status">
          {notice}
        </p>
      )}

      <div className="overflow-hidden rounded-card border border-border bg-surface lift-1">
        {/* Select-all header (only when there are selectable members). */}
        {selectableIds.length > 0 && (
          <div className="flex items-center gap-3 border-b border-border px-4 py-2.5 text-meta font-medium text-muted">
            <Checkbox checked={allSelected} onChange={toggleAll} disabled={anyPending} aria-label={query ? "Select matching members" : "Select all members"} />
            <span>{query ? 'Select matching members' : 'Select all'}</span>
          </div>
        )}

        <ul className="divide-y divide-border">
          {visible.map((row) => {
            const suspended = row.status === 'suspended'
            const rowBusy = busyId === row.profileId && rowPending
            return (
              <li
                key={row.profileId}
                className={cn(
                  'flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap',
                  suspended && 'opacity-60',
                )}
              >
                {/* The owner has no box; the gutter takes the same `tap-target` floor the Checkbox
                    wrapper claims, so every row stays aligned at any tap floor. */}
                {row.isOwner ? (
                  <span className="tap-target shrink-0" aria-hidden />
                ) : (
                  <Checkbox
                    checked={selected.has(row.profileId)}
                    onChange={() => toggle(row.profileId)}
                    disabled={anyPending}
                    aria-label={`Select ${row.displayName}`}
                  />
                )}

                <Avatar row={row} />

                <div className="min-w-0 flex-1">
                  {row.handle ? (
                    <Link
                      href={`/people/${row.handle}`}
                      className="inline-flex items-center gap-1.5 truncate text-body-sm font-semibold text-text transition-colors hover:text-primary-strong"
                    >
                      {row.displayName}
                    </Link>
                  ) : (
                    <span className="text-body-sm font-semibold text-text">{row.displayName}</span>
                  )}
                  <p className="truncate text-meta text-muted">
                    {row.handle && row.displayName !== '@' + row.handle && '@' + row.handle}
                    {suspended && <span className="ml-2 font-medium text-warning">Suspended</span>}
                  </p>
                </div>

                {/* The owner is shown read-only; members get the role select + actions. */}
                {row.isOwner ? (
                  <span className="shrink-0 text-body-sm font-medium text-primary-strong">Owner</span>
                ) : (
                  <div className="flex shrink-0 items-center gap-2">
                    <Select
                      value={row.role}
                      onChange={(e) => onRole(row.profileId, e.target.value as SpaceRole)}
                      disabled={anyPending || suspended}
                      aria-label={`Role for ${row.displayName}`}
                      title={suspended ? 'Reactivate to change the role' : undefined}
                      options={ROLE_OPTIONS}
                      wrapperClassName="inline-block w-max max-w-full"
                      className="text-meta"
                    />

                    {suspended ? (
                      <IconButton
                        variant="bordered"
                        tone="success"
                        label={`Reactivate ${row.displayName}`}
                        onClick={() =>
                          onRowAction(row.profileId, reactivateMember, 'Member reactivated.')
                        }
                        disabled={anyPending}
                      >
                        <UserCheck className="h-4 w-4" aria-hidden />
                      </IconButton>
                    ) : (
                      <IconButton
                        variant="bordered"
                        tone="warning"
                        label={`Suspend ${row.displayName}`}
                        onClick={() =>
                          setReview({ kind: 'suspend', ids: [row.profileId] })
                        }
                        disabled={anyPending}
                      >
                        <UserMinus className="h-4 w-4" aria-hidden />
                      </IconButton>
                    )}

                    <IconButton
                      variant="bordered"
                      tone="danger"
                      label={`Remove ${row.displayName}`}
                      onClick={() => setReview({ kind: 'remove', ids: [row.profileId] })}
                      disabled={anyPending}
                    >
                      {rowBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      ) : (
                        <Trash2 className="h-4 w-4" aria-hidden />
                      )}
                    </IconButton>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </div>

      <p className="text-meta text-subtle">
        Collaborators work on assigned projects. Editors can update the Space. Moderators also
        look after the wall and chat. Owners and {ROLE_LABEL.admin}s can invite people and manage
        the team. Suspending a member pauses their access and keeps their history.
      </p>
    </div>
  )
}
