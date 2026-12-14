import Link from 'next/link'
import { GraduationCap } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { EmptyState } from '@/components/ui/empty-state'
import { StatCard } from '@/components/ui/stat-card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { Field } from '@/components/ui/field'
import { STAFF_ROLE_LABEL } from '@/lib/core/staff-roles'
import { groupLabel } from '@/lib/team/team-core'
import { TRACKS } from '@/lib/team/onboarding/contract'
import { seatLine } from '@/lib/team/onboarding/assign'
import { loadOnboardingRoster, type RosterPerson } from '@/lib/team/onboarding/assign-store'
import { CopyInvite } from '@/components/circles/copy-invite'
import { SITE_URL } from '@/lib/site'
import { formatDateMedium } from '@/lib/format-date'
import { ONBOARDING_LINK_PATH } from '@/lib/team/onboarding/link'
import { enrollAssignedAction, mintOnboardingLinkAction, revokeOnboardingLinkAction, saveOnboardingAction } from './actions'

// TEAM ONBOARDING, THE JANITOR'S PAGE (LIVE-3786, owner 2026-12-14: "send a new employee like Emily a link or
// assign it to that employee on the website"). Every teammate, with an account or not yet: the tracks the role
// rules give them, a tick for each extra layer, a buddy, and Save. Saving writes the picks onto their Team tag
// and enrolls anyone who has an account in each track's Journey. Nothing on this page emails or notifies anyone.
export const dynamic = 'force-dynamic'

const SEAT_LABEL = { done: 'Finished', enrolled: 'Enrolled', ready: 'Not enrolled yet', waiting: 'Not built yet' } as const
const SEAT_TONE = { done: 'success', enrolled: 'primary', ready: 'warning', waiting: 'neutral' } as const

// THE ONBOARDING LINK (LIVE-3787): the Janitor makes it, copies it and sends it himself, by text or in person.
// Frequency never sends it. It works once, for 14 days, and a new link or Revoke ends the old one.
function OnboardingLink({ p }: { p: RosterPerson }) {
  const live = p.link?.token ? `${SITE_URL}${ONBOARDING_LINK_PATH}/${p.link.token}` : null
  return (
    <div className="mt-4 border-t border-border pt-4">
      <p className="text-meta font-semibold uppercase text-muted">Onboarding link</p>
      {live && p.link ? (
        <>
          <p className="mt-1 text-meta text-muted">Works once, until {formatDateMedium(p.link.exp)}. Send it yourself. Frequency never emails it.</p>
          <div className="mt-2 break-all"><CopyInvite text={live} /></div>
        </>
      ) : (
        <p className="mt-1 text-meta text-muted">
          {p.link?.usedAt ? `Their link was used ${formatDateMedium(p.link.usedAt)}.` : p.link ? 'Their link has expired.' : 'No link yet.'}{' '}
          {p.pending ? 'Opening one and signing in puts them on the Team and enrolls them.' : 'Opening one enrolls them and lands them on their onboarding.'}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <form action={mintOnboardingLinkAction}>
          <input type="hidden" name="id" value={p.id} />
          <Button type="submit" size="sm" variant="secondary">{live ? 'Replace with a new link' : 'Make an onboarding link'}</Button>
        </form>
        {live && (
          <form action={revokeOnboardingLinkAction}>
            <input type="hidden" name="id" value={p.id} />
            <Button type="submit" size="sm" variant="ghost">Revoke</Button>
          </form>
        )}
      </div>
    </div>
  )
}

type Flash = 'saved' | 'error' | 'linked' | 'revoked' | null

function Person({ p, buddies, flash }: { p: RosterPerson; buddies: { value: string; label: string }[]; flash: Flash }) {
  const seats = Object.fromEntries(p.tracks.map((t) => [t.slug, t.seat]))
  return (
    <li className="flex flex-col rounded-card border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold text-text">{p.name}</p>
          <p className="truncate text-body-sm text-muted">{p.position || 'No position yet'}</p>
        </div>
        <span className="flex flex-wrap gap-1">
          <Badge tone={p.group === 'staff' ? 'primary' : p.group === 'volunteer' ? 'success' : 'neutral'} size="sm">{groupLabel(p.group)}</Badge>
          {p.staffRole && <Badge size="sm">{STAFF_ROLE_LABEL[p.staffRole]}</Badge>}
          {p.pending && <Badge tone="warning" size="sm">No account yet</Badge>}
          <Badge tone={p.assigned ? 'success' : 'neutral'} size="sm">{p.assigned ? 'Assigned' : 'Not assigned'}</Badge>
        </span>
      </div>

      {flash === 'saved' && <p role="status" className="mt-3 rounded-card bg-success-bg p-2 text-body-sm text-text">Saved. {p.pending ? 'They are enrolled when they sign in.' : 'Their tracks are up to date.'}</p>}
      {flash === 'linked' && <p role="status" className="mt-3 rounded-card bg-success-bg p-2 text-body-sm text-text">Link ready below. Copy it and send it yourself.</p>}
      {flash === 'revoked' && <p role="status" className="mt-3 rounded-card bg-success-bg p-2 text-body-sm text-text">Link revoked. It no longer opens.</p>}
      {flash === 'error' && <p role="alert" className="mt-3 rounded-card bg-danger-bg p-2 text-body-sm text-text">That did not save. Nothing changed. Try again.</p>}

      <div className="mt-4">
        <p className="text-meta font-semibold uppercase text-muted">Tracks now</p>
        <ul className="mt-1 space-y-1 text-body-sm">
          {p.tracks.map((t) => (
            <li key={t.slug} className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate text-text">{t.code}. {t.title}{t.core && <span className="text-muted"> · core</span>}</span>
              {!p.pending && p.assigned && <Badge tone={SEAT_TONE[t.seat]} size="sm">{SEAT_LABEL[t.seat]}</Badge>}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-meta text-muted">
          {p.pending ? 'No account yet, so no seats. Saving keeps their layers ready for the day they sign in.' : p.assigned ? seatLine(seats) : 'Save to assign these tracks and enroll them.'}
        </p>
      </div>

      <form action={saveOnboardingAction} className="mt-4 space-y-3 border-t border-border pt-4">
        <input type="hidden" name="id" value={p.id} />
        <fieldset>
          <legend className="text-meta font-semibold uppercase text-muted">Layers</legend>
          <p className="text-meta text-muted">The core (A, B, C) is always on. Tick any layer to add it; untick one to leave it out.</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {p.layers.map((l) => (
              <Checkbox key={l.slug} name="layer" value={l.slug} defaultChecked={l.on} label={`${l.code}. ${l.title}`} hint={l.byRule ? 'Opened by their role' : undefined} />
            ))}
          </div>
        </fieldset>
        <Field label="Buddy">
          <Select name="buddy" defaultValue={p.buddy ?? ''} emptyLabel="You, the Janitor who assigns" options={buddies.filter((b) => b.value !== p.id)} />
        </Field>
        <Button type="submit" size="sm" variant={p.assigned ? 'secondary' : 'primary'}>{p.assigned ? 'Save' : p.pending ? 'Save and assign' : 'Save, assign and enroll'}</Button>
      </form>
      <OnboardingLink p={p} />
    </li>
  )
}

export default async function TeamOnboardingPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; linked?: string; revoked?: string; caught?: string }> }) {
  await requireAdmin('admin')
  const sp = await searchParams
  const { people, built } = await loadOnboardingRoster()
  const buddies = people.filter((p) => !p.pending).map((p) => ({ value: p.id, label: p.name }))
  const assigned = people.filter((p) => p.assigned)
  const owed = assigned.filter((p) => !p.pending).reduce((n, p) => n + p.tracks.filter((t) => t.seat === 'ready').length, 0)
  const caught = sp.caught != null && /^\d+$/.test(sp.caught) ? Number(sp.caught) : null

  return (
    <AdminTemplate
      eyebrow="Team"
      icon={GraduationCap}
      title="Team onboarding"
      description="Set each teammate's tracks and buddy, then copy their onboarding link. Saving enrolls anyone who has an account. Nothing here emails anyone."
      width="wide"
      actions={<Link href="/admin/team" className="text-body-sm font-semibold text-primary underline-offset-4 hover:underline">Open Team</Link>}
    >
      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="On the team" value={people.length} detail={`${people.filter((p) => p.pending).length} with no account yet`} />
        <StatCard label="Assigned" value={assigned.length} detail={`${people.length - assigned.length} not assigned`} />
        <StatCard label="Tracks built" value={`${built} of ${TRACKS.length}`} detail={built < TRACKS.length ? 'Tracks not built yet are skipped for now' : 'Every track is live'} />
        <StatCard label="Seats owed" value={owed} detail={owed > 0 ? 'Assigned people missing a seat' : 'Everyone assigned is enrolled'} />
      </div>

      {caught != null && <p role="status" className="mb-6 rounded-card bg-success-bg p-3 text-body-sm text-text">{caught === 0 ? 'Everyone assigned already had every seat.' : `Added ${caught} ${caught === 1 ? 'seat' : 'seats'}.`}</p>}

      {people.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="Nobody is on the Team yet"
          description="Add someone on the Team page first. Then set their tracks here."
          action={<Link href="/admin/team" className="font-semibold text-primary hover:underline">Open Team</Link>}
        />
      ) : (
        <>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {people.map((p) => <Person key={p.id} p={p} buddies={buddies} flash={sp.saved === p.id ? 'saved' : sp.linked === p.id ? 'linked' : sp.revoked === p.id ? 'revoked' : sp.error === p.id ? 'error' : null} />)}
          </ul>
          <form action={enrollAssignedAction} className="mt-8 flex flex-wrap items-center gap-3 rounded-card border border-border bg-surface p-4">
            <p className="min-w-0 flex-1 text-body-sm text-muted">A track built after someone was assigned, or a teammate who has signed up since, gets their seats here. Only people you have assigned are enrolled.</p>
            <input type="hidden" name="run" value="catch-up" />
            <Button type="submit" size="sm" variant="secondary">Catch up enrollments</Button>
          </form>
        </>
      )}
    </AdminTemplate>
  )
}
