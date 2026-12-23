'use client'

import { formatDateMedium } from '@/lib/format-date'
import { useEffect, useRef, useState, useTransition } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import {
  Search, ChevronDown, ChevronUp, Mail, Pencil,
  UserX, UserCheck, Trash2, Loader2, Check, Sparkles, AlertCircle,
} from 'lucide-react'
import { getInitials } from '@/lib/utils'
import { avatarSrc, avatarFocusStyle } from '@/lib/images/avatar-focus'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, Input, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import {
  assignRole, assignWebRole, deactivateMember, reactivateMember,
  sendMagicLink, updateMemberProfile, deleteUserAccount,
} from '../actions'
import { EconomyPanel } from './economy-panel'
import { toggleSpotlightEnabled, resetSpotlightToDefault, forceUnpublishSpotlight } from './spotlight-actions'

import { type CommunityRole, RoleBadge } from '@/lib/community-roles'
import { GRANTABLE_COMMUNITY_ROLES, isGrantableCommunityRole } from '@/lib/core/roles'

// The bolder label these profile fields already wore, handed to `Field` so the association
// (which the bare <label> never had - no htmlFor, no wrapping) comes from the primitive.
const PROFILE_LABEL = 'text-body-sm font-bold text-text'

const ROLES: CommunityRole[] = ['member', 'crew', 'host', 'guide', 'mentor', 'janitor']

interface Member {
  id: string
  auth_user_id: string | null
  display_name: string
  handle: string
  avatar_url: string | null
  bio: string | null
  community_role: string
  /** Coarse web_role. Staff values stay read-only here; none/moderator can be granted. */
  web_role: string
  is_active: boolean | null
  /** The system voice (Vera, ADR-231): no sign-in, can't be deleted, chip reads Moderator. */
  is_system?: boolean
  created_at: string | null
  current_season_rank: string | null
  current_season_zaps: number | null
  regionName: string | null
  /** Derived from meta server-side — is this member's Spotlight page turned on?
   *  The raw meta blob is never sent to the client (it holds PII). */
  spotlightEnabled: boolean
}

export function MemberAdmin({
  members,
  emailMap,
  canGrantModerator = false,
  canManageAccounts = false,
}: {
  members: Member[]
  emailMap: Record<string, string>
  canGrantModerator?: boolean
  /** SCAN-755: the page admits Operations / Support staff (ADR-223), but edit profile, the
   *  sign-in link, deactivate / reactivate and delete are web_role janitor actions server-side.
   *  Only a janitor viewer sees those buttons, so a staffer is never handed a button that fails. */
  canManageAccounts?: boolean
}) {
  // Deep-link support: a profile's "Manage account" link lands here as
  // ?q=<handle>&member=<id> — pre-filter the roster to that member and open their row.
  const sp = useSearchParams()
  const [query, setQuery] = useState(sp.get('q') ?? '')
  const [roleFilter, setRoleFilter] = useState<string>('all')
  const [showInactive, setShowInactive] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(sp.get('member'))
  // SRCH-004: the page loads the newest 200 members, so a typed search also goes to the server (?q=),
  // which answers with every match. The list still filters instantly while the request is in flight.
  const router = useRouter()
  const pathname = usePathname()
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (debounce.current) clearTimeout(debounce.current) }, [])
  function search(next: string) {
    setQuery(next)
    if (debounce.current) clearTimeout(debounce.current)
    debounce.current = setTimeout(() => {
      const params = new URLSearchParams(sp.toString())
      const trimmed = next.trim()
      if (trimmed.length >= 2) params.set('q', trimmed)
      else params.delete('q')
      params.delete('member')
      if ((sp.get('q') ?? '') === (params.get('q') ?? '')) return
      router.replace(params.toString() ? `${pathname}?${params.toString()}` : pathname, { scroll: false })
    }, 400)
  }

  const filtered = members.filter(m => {
    if (!showInactive && !m.is_active) return false
    if (roleFilter !== 'all' && m.community_role !== roleFilter) return false
    if (query) {
      const q = query.toLowerCase()
      const email = emailMap[m.id]?.toLowerCase() ?? ''
      return m.display_name.toLowerCase().includes(q) ||
        m.handle.toLowerCase().includes(q) ||
        email.includes(q)
    }
    return true
  })

  return (
    <div>
      {/* Filters */}
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-subtle" />
          <Input
            type="text"
            aria-label="Search members"
            value={query}
            onChange={e => search(e.target.value)}
            placeholder="Search by name, handle, or email..."
            className="pl-9"
          />
        </div>
        <Select
          aria-label="Filter by role"
          value={roleFilter}
          onChange={e => setRoleFilter(e.target.value)}
          wrapperClassName="inline-block w-max max-w-full"
        >
          <option value="all">All roles</option>
          {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
        </Select>
        <Checkbox
          wrapperClassName="gap-1.5"
          label="Show inactive"
          checked={showInactive}
          onChange={e => setShowInactive(e.target.checked)}
        />
      </div>

      {/* Member list */}
      <div className="rounded-card border border-border bg-surface lift-1 overflow-hidden divide-y divide-border">
        {filtered.length === 0 ? (
          <p className="text-body-sm text-subtle text-center py-8">No members found.</p>
        ) : (
          filtered.map(m => (
            <MemberRow
              key={m.id}
              member={m}
              email={emailMap[m.id] ?? null}
              isExpanded={expandedId === m.id}
              onToggle={() => setExpandedId(expandedId === m.id ? null : m.id)}
              canGrantModerator={canGrantModerator}
              canManageAccounts={canManageAccounts}
            />
          ))
        )}
      </div>

      {filtered.length < members.length && (
        <p className="text-meta text-subtle mt-3">Showing {filtered.length} of {members.length} members</p>
      )}
    </div>
  )
}

function MemberRow({
  member: m,
  email,
  isExpanded,
  onToggle,
  canGrantModerator,
  canManageAccounts,
}: {
  member: Member
  email: string | null
  isExpanded: boolean
  onToggle: () => void
  canGrantModerator: boolean
  canManageAccounts: boolean
}) {
  const [isPending, startTransition] = useTransition()
  const [editMode, setEditMode] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmDeactivate, setConfirmDeactivate] = useState(false)
  const [spotlightOn, setSpotlightOn] = useState(m.spotlightEnabled)

  const initials = getInitials(m.display_name)

  // SCAN-755: every handler catches. React 19 rethrows an error thrown inside an async
  // transition to the nearest error boundary (app/(main)/admin/error.tsx), so a bare await on a
  // server action that throws (Unauthorized, a duplicate handle, a non-https avatar URL) replaced
  // the whole admin page with the error screen. The row's status line shows it instead.
  function handleRoleChange(role: string) {
    startTransition(async () => {
      try {
        await assignRole(m.id, role as CommunityRole)
        setStatus(`Role changed to ${role}`)
      } catch (err) {
        setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`)
      }
      setTimeout(() => setStatus(null), 3000)
    })
  }

  function handleWebRoleChange(role: string) {
    startTransition(async () => {
      try {
        await assignWebRole(m.id, role === 'moderator' ? 'moderator' : 'none')
        setStatus(role === 'moderator' ? 'Platform moderator granted' : 'Platform moderator cleared')
      } catch (err) {
        setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`)
      }
      setTimeout(() => setStatus(null), 3000)
    })
  }

  function handleSendMagicLink() {
    startTransition(async () => {
      try {
        const result = await sendMagicLink(m.id)
        setStatus(`Sign-in link sent to ${result.email}`)
      } catch (err) {
        setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`)
      }
      setTimeout(() => setStatus(null), 3000)
    })
  }

  function handleDeactivate() {
    startTransition(async () => {
      try {
        await deactivateMember(m.id)
        setStatus('Member deactivated')
        setConfirmDeactivate(false)
      } catch (err) {
        setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`)
      }
      setTimeout(() => setStatus(null), 3000)
    })
  }

  function handleReactivate() {
    startTransition(async () => {
      try {
        await reactivateMember(m.id)
        setStatus('Member reactivated')
      } catch (err) {
        setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`)
      }
      setTimeout(() => setStatus(null), 3000)
    })
  }

  function handleDelete() {
    startTransition(async () => {
      try {
        await deleteUserAccount(m.id)
        setStatus('Account deleted')
        setConfirmDelete(false)
      } catch (err) {
        setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`)
        setTimeout(() => setStatus(null), 6000)
      }
    })
  }

  function handleProfileSave(fd: FormData) {
    startTransition(async () => {
      try {
        await updateMemberProfile(m.id, fd)
        // The form closes only on success, so a rejected save keeps what was typed.
        setEditMode(false)
        setStatus('Profile updated')
      } catch (err) {
        setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`)
      }
      setTimeout(() => setStatus(null), 3000)
    })
  }

  function handleToggleSpotlight() {
    const next = !spotlightOn
    startTransition(async () => {
      try {
        await toggleSpotlightEnabled(m.id, next)
        setSpotlightOn(next)
        setStatus(next ? 'Spotlight turned on for this member' : 'Spotlight turned off')
      } catch (err) {
        setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`)
      }
      setTimeout(() => setStatus(null), 2500)
    })
  }

  return (
    <div className={`${!m.is_active ? 'opacity-50' : ''}`}>
      {/* Summary row */}
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-surface-elevated transition-colors text-left"
      >
        {m.avatar_url ? (
          <Image src={avatarSrc(m.avatar_url)} alt={m.display_name} width={36} height={36} className="w-9 h-9 rounded-pill object-cover shrink-0" style={avatarFocusStyle(m.avatar_url)} />
        ) : (
          <div className="w-9 h-9 rounded-pill bg-surface-elevated text-muted text-meta font-semibold flex items-center justify-center shrink-0">
            {initials}
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-body-sm font-semibold text-text truncate">{m.display_name}</span>
            <RoleBadge role={m.is_system ? 'moderator' : m.community_role} className="text-meta leading-tight" />
            {m.is_system && <span className="text-meta px-1.5 py-0.5 rounded-md font-medium bg-primary-bg text-primary-strong">System</span>}
            {!m.is_active && <span className="text-meta px-1.5 py-0.5 rounded-md font-medium bg-danger-bg text-danger">Inactive</span>}
          </div>
          <p className="text-meta text-subtle truncate">
            @{m.handle}
            {email && <> &middot; {email}</>}
          </p>
        </div>
        {isPending ? (
          <Loader2 className="w-4 h-4 animate-spin text-subtle shrink-0" />
        ) : isExpanded ? (
          <ChevronUp className="w-4 h-4 text-subtle shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-subtle shrink-0" />
        )}
      </button>

      {/* Expanded detail panel */}
      {isExpanded && (
        <div className="px-4 pb-4 pt-1 bg-surface/50 dark:bg-surface-elevated/20">
          {status && (
            status.startsWith('Error:') ? (
              <div role="alert" className="flex items-center gap-2 mb-3 text-meta font-medium text-danger bg-danger-bg/30 px-3 py-2 rounded-control">
                <AlertCircle className="w-3.5 h-3.5" /> {status}
              </div>
            ) : (
              <div className="flex items-center gap-2 mb-3 text-meta font-medium text-success bg-success-bg/30 px-3 py-2 rounded-control">
                <Check className="w-3.5 h-3.5" /> {status}
              </div>
            )
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <p className="text-body-sm font-bold text-text mb-1">Details</p>
              <div className="text-meta text-muted space-y-1">
                {m.created_at && <p>Joined {formatDateMedium(m.created_at)}</p>}
                {m.regionName && <p>Region: {m.regionName}</p>}
                {m.current_season_rank && <p>Rank: {m.current_season_rank} ({m.current_season_zaps ?? 0} zaps)</p>}
                <p>
                  <Link href={`/people/${m.handle}`} className="text-primary-strong hover:underline">View profile →</Link>
                </p>
              </div>
            </div>
            <div>
              {/* A <p> is not a label. The role picker takes its name from the member it acts on,
                  which is also what makes the name unique in a list of expanded members. */}
              <p className="text-body-sm font-bold text-text mb-1">Role</p>
              <Select
                aria-label={`Role for ${m.display_name}`}
                value={m.community_role}
                onChange={e => handleRoleChange(e.target.value)}
                disabled={isPending}
                className="text-meta"
              >
                {(isGrantableCommunityRole(m.community_role) ? GRANTABLE_COMMUNITY_ROLES : [...GRANTABLE_COMMUNITY_ROLES, m.community_role]).map(r => (
                  <option key={r} value={r} disabled={!isGrantableCommunityRole(r)}>{r}</option>
                ))}
              </Select>
              {m.web_role === 'admin' || m.web_role === 'janitor' ? (
                <p className="mt-2 text-meta text-muted">
                  {m.web_role === 'janitor' ? 'Executive Admin' : 'Site Admin'}
                </p>
              ) : canGrantModerator ? (
                <Select
                  aria-label={`Platform role for ${m.display_name}`}
                  value={m.web_role === 'moderator' ? 'moderator' : 'none'}
                  onChange={e => handleWebRoleChange(e.target.value)}
                  disabled={isPending}
                  className="mt-2 text-meta"
                >
                  <option value="none">No platform role</option>
                  <option value="moderator">Platform moderator</option>
                </Select>
              ) : m.web_role === 'moderator' ? (
                <p className="mt-2 text-meta text-muted">Platform moderator</p>
              ) : null}
            </div>
          </div>

          {/* Edit profile form */}
          {editMode ? (
            <form action={handleProfileSave} className="space-y-3 mb-4 rounded-card border border-border p-3 bg-surface">
              <Field label="Display name" labelClassName={PROFILE_LABEL}>
                <Input name="display_name" defaultValue={m.display_name} className="py-1.5 text-meta" />
              </Field>
              <Field label="Handle" labelClassName={PROFILE_LABEL}>
                <Input name="handle" defaultValue={m.handle} className="py-1.5 text-meta" />
              </Field>
              <Field label="Bio" labelClassName={PROFILE_LABEL}>
                <Textarea name="bio" defaultValue={m.bio ?? ''} rows={2} className="py-1.5 text-meta resize-none" />
              </Field>
              <Field label="Avatar URL" labelClassName={PROFILE_LABEL}>
                <Input name="avatar_url" type="url" defaultValue={m.avatar_url ?? ''} placeholder="https://…" className="py-1.5 text-meta" />
              </Field>
              <div className="flex items-center gap-2">
                <Button type="submit" size="sm" disabled={isPending}>
                  Save changes
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setEditMode(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : null}

          {/* Economy: gem / zap grant + revoke */}
          <div className="mb-4">
            <EconomyPanel profileId={m.id} displayName={m.display_name} />
          </div>

          {/* Action buttons. Edit profile, the sign-in link, deactivate / reactivate and delete
              are janitor-only server-side (app/(main)/admin/actions.ts), so only a janitor viewer
              gets them (SCAN-755). Spotlight switches stay for every admitted staffer. */}
          <div className="flex items-center gap-2 flex-wrap">
            {canManageAccounts && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setEditMode(!editMode)}
              >
                <Pencil className="w-3 h-3" /> Edit profile
              </Button>
            )}
            {/* Spotlight page (opt-in public mini-site) — off for everyone by
                default, flipped on here per member to let them set theirs up. */}
            {!m.is_system && (
              <Button
                variant={spotlightOn ? 'successOutline' : 'secondary'}
                size="sm"
                onClick={handleToggleSpotlight}
                disabled={isPending}
              >
                <Sparkles className="w-3 h-3" />
                {spotlightOn ? 'Spotlight on' : 'Turn on Spotlight'}
              </Button>
            )}
            {!m.is_system && spotlightOn && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isPending}
                  onClick={() => startTransition(async () => {
                    try { await forceUnpublishSpotlight(m.id); setStatus('Spotlight unpublished') }
                    catch (err) { setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`) }
                    setTimeout(() => setStatus(null), 2500)
                  })}
                >
                  Unpublish Spotlight
                </Button>
                <Button
                  variant="warningOutline"
                  size="sm"
                  disabled={isPending}
                  onClick={() => startTransition(async () => {
                    try { await resetSpotlightToDefault(m.id); setStatus('Spotlight reset to default') }
                    catch (err) { setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`) }
                    setTimeout(() => setStatus(null), 2500)
                  })}
                >
                  Reset Spotlight
                </Button>
              </>
            )}
            {/* No sign-in link or delete for the system voice: she has no auth user,
                and deleteUserAccount guards her server-side anyway (ADR-231). */}
            {canManageAccounts && !m.is_system && (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleSendMagicLink}
                disabled={isPending}
              >
                <Mail className="w-3 h-3" /> Send sign-in link
              </Button>
            )}
            {!canManageAccounts ? null : !m.is_active ? (
              <Button variant="successOutline" size="sm" onClick={handleReactivate} disabled={isPending}>
                <UserCheck className="w-3 h-3" /> Reactivate
              </Button>
            ) : !confirmDeactivate ? (
              <Button variant="warningOutline" size="sm" onClick={() => setConfirmDeactivate(true)} disabled={isPending}>
                <UserX className="w-3 h-3" /> Deactivate
              </Button>
            ) : (
              <div className="flex items-center gap-1.5">
                <span className="text-meta text-warning font-medium">Deactivate this member?</span>
                <Button variant="warningOutline" size="sm" onClick={handleDeactivate} disabled={isPending}>
                  Yes, deactivate
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmDeactivate(false)}>
                  Cancel
                </Button>
              </div>
            )}
            {!canManageAccounts || m.is_system ? null : !confirmDelete ? (
              <Button variant="dangerOutline" size="sm" onClick={() => setConfirmDelete(true)}>
                <Trash2 className="w-3 h-3" /> Delete account
              </Button>
            ) : (
              <div className="flex items-center gap-1.5">
                <span className="text-meta text-danger font-medium">Are you sure?</span>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={handleDelete}
                  disabled={isPending}
                >
                  Yes, delete
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
