import Link from 'next/link'
import { GraduationCap } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button, buttonClasses } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { Field } from '@/components/ui/field'
import { STAFF_ROLE_LABEL } from '@/lib/core/staff-roles'
import { groupLabel } from '@/lib/team/team-core'
import { ONBOARDING_HOME, TRACKS } from '@/lib/team/onboarding/contract'
import { seatLine } from '@/lib/team/onboarding/assign'
import { loadOnboardingRoster, type RosterPerson } from '@/lib/team/onboarding/assign-store'
import { CopyInvite } from '@/components/circles/copy-invite'
import { SITE_URL } from '@/lib/site'
import { formatDateMedium } from '@/lib/format-date'
import { ONBOARDING_LINK_PATH } from '@/lib/team/onboarding/link'
import { loadTeamBoard } from '@/lib/team/team'
import { suggestBuddy } from '@/lib/team/team-rhythm'
import { enrollAssignedAction, mintOnboardingLinkAction, revokeOnboardingLinkAction, saveOnboardingAction } from './actions'

export const metadata = { title: 'Team onboarding · Admin' }

// TEAM ONBOARDING, THE JANITOR'S PAGE (LIVE-3786, owner 2026-12-14: "send a new employee like Emily a link or
// assign it to that employee on the website"). Every teammate, with an account or not yet: the tracks the role
// rules give them, a tick for each extra layer, a buddy, and Save. Saving writes the picks onto their Team tag
// and enrolls anyone who has an account in each track's Journey. Nothing on this page emails or notifies anyone.
export const dynamic = 'force-dynamic'

// ONE STATE, ONE ACTION (owner 2026-12-14: "super confusing"). Each teammate is a row: who they are, one line
// that says where they stand, and the one button that moves them on. Not set up: "Set up onboarding" saves the
// layers their role already opens. Set up: copy (or make) their onboarding link. Changing layers or the buddy is
// tucked under "Change tracks or buddy"; the core-plus-layers model is unchanged.

type Flash = 'saved' | 'error' | 'linked' | 'revoked' | null

const FLASH: Record<Exclude<Flash, null>, { text: string; alert?: boolean }> = {
  saved: { text: 'Saved.' },
  linked: { text: 'Link ready. Copy it and send it yourself.' },
  revoked: { text: 'Link revoked. It no longer opens.' },
  error: { text: 'That did not save. Nothing changed. Try again.', alert: true },
}

function stateLine(p: RosterPerson): string {
  const layers = p.layers.filter((l) => l.on).length
  const tracks = `the core and ${layers} ${layers === 1 ? 'layer' : 'layers'}`
  if (!p.assigned) return `Not set up yet. Their role gives them ${tracks}.`
  if (p.pending) return `Set up with ${tracks}. They are enrolled when they make an account.`
  return seatLine(Object.fromEntries(p.tracks.map((t) => [t.slug, t.seat])))
}

function PrimaryAction({ p, me, suggested }: { p: RosterPerson; me: boolean; suggested: string | null }) {
  // Your own row (owner 2026-12-15: "I'd like to jump back into mine, but there's no link"): a straight way back
  // into your onboarding. It never makes a link; a link is for sending to someone else.
  if (me && p.assigned) {
    return <Link href={ONBOARDING_HOME} className={buttonClasses('primary', 'sm')}>Open my onboarding</Link>
  }
  if (!p.assigned) {
    return (
      <form action={saveOnboardingAction}>
        <input type="hidden" name="id" value={p.id} />
        <input type="hidden" name="buddy" value={p.buddy ?? suggested ?? ''} />
        {p.layers.filter((l) => l.on).map((l) => <input key={l.slug} type="hidden" name="layer" value={l.slug} />)}
        <Button type="submit" size="sm">{p.pending ? 'Set up onboarding' : 'Set up and enroll'}</Button>
      </form>
    )
  }
  const live = p.link?.token ? `${SITE_URL}${ONBOARDING_LINK_PATH}/${p.link.token}` : null
  if (live && p.link) {
    return (
      <div className="flex flex-col items-start gap-1 sm:items-end">
        <div className="flex flex-wrap gap-2">
          <CopyInvite text={live} label="Copy onboarding link" button />
          <form action={revokeOnboardingLinkAction}>
            <input type="hidden" name="id" value={p.id} />
            <Button type="submit" size="sm" variant="ghost">Revoke</Button>
          </form>
        </div>
        <p className="text-meta text-muted">Works once, until {formatDateMedium(p.link.exp)}. Frequency never sends it.</p>
        <p className="max-w-xs select-all break-all text-meta text-subtle">{live}</p>
      </div>
    )
  }
  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <form action={mintOnboardingLinkAction}>
        <input type="hidden" name="id" value={p.id} />
        <Button type="submit" size="sm" variant="secondary">{p.link ? 'Make a new onboarding link' : 'Make onboarding link'}</Button>
      </form>
      {p.link && <p className="text-meta text-muted">{p.link.usedAt ? `Last link used ${formatDateMedium(p.link.usedAt)}.` : 'Last link expired.'}</p>}
    </div>
  )
}

type SuggestedBuddy = { id: string; name: string; reason: string } | null

function Person({ p, me, buddies, flash, suggested }: { p: RosterPerson; me: boolean; buddies: { value: string; label: string }[]; flash: Flash; suggested: SuggestedBuddy }) {
  const role = p.staffRole ? STAFF_ROLE_LABEL[p.staffRole] : groupLabel(p.group)
  return (
    <li className="py-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="font-semibold text-text">
            {p.name}
            <span className="font-normal text-muted"> · {p.position || role}</span>
          </p>
          <p className="mt-1 flex items-center gap-2 text-body-sm text-muted">
            <Badge tone={p.assigned ? 'success' : 'warning'} size="sm">{p.assigned ? 'Set up' : 'Not set up'}</Badge>
            <span>{stateLine(p)}</span>
          </p>
        </div>
        <PrimaryAction p={p} me={me} suggested={suggested?.id ?? null} />
      </div>
      {suggested && !p.buddy ? (
        <p className="mt-2 text-body-sm text-muted" data-onboarding-buddy-suggestion>
          Suggested buddy: <span className="font-semibold text-text">{suggested.name}</span>, the best chart fit who has room. {suggested.reason}.
        </p>
      ) : null}

      {flash && (
        <p role={FLASH[flash].alert ? 'alert' : 'status'} className={`mt-3 rounded-card p-2 text-body-sm text-text ${FLASH[flash].alert ? 'bg-danger-bg' : 'bg-success-bg'}`}>
          {FLASH[flash].text}
        </p>
      )}

      <details className="mt-3">
        <summary className="cursor-pointer text-body-sm font-semibold text-primary">Change tracks or buddy</summary>
        <form action={saveOnboardingAction} className="mt-3 space-y-3 rounded-card border border-border bg-surface p-4">
          <input type="hidden" name="id" value={p.id} />
          <fieldset>
            <legend className="text-body-sm text-muted">Everyone gets the core (A, B, C). Layers ticked now come from their role; change any.</legend>
            <div className="mt-2 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {p.layers.map((l) => (
                <Checkbox key={l.slug} name="layer" value={l.slug} defaultChecked={l.on} label={`${l.code}. ${l.title}`} />
              ))}
            </div>
          </fieldset>
          <Field label="Buddy">
            <Select name="buddy" defaultValue={p.buddy ?? suggested?.id ?? ''} emptyLabel="You" options={buddies.filter((b) => b.value !== p.id)} />
          </Field>
          <Button type="submit" size="sm" variant="secondary">{p.assigned ? 'Save changes' : p.pending ? 'Save and set up' : 'Save and enroll'}</Button>
        </form>
      </details>
    </li>
  )
}

export default async function TeamOnboardingPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; linked?: string; revoked?: string; caught?: string }> }) {
  const admin = await requireAdmin('admin')
  const sp = await searchParams
  const [{ people, built }, { board, astro }] = await Promise.all([loadOnboardingRoster(), loadTeamBoard()])
  // ONBOARDING BUDDY (Birth Chart Resonance T2): for anyone without a buddy yet, the best chart fit on the Team
  // who has an account and room this week. It only fills the default; the Janitor can pick anyone.
  const suggestedFor = (id: string): SuggestedBuddy => {
    const b = suggestBuddy(id, board.cards, astro)
    return b && people.some((x) => x.id === b.id && !x.pending) ? { id: b.id, name: b.name, reason: b.reason } : null
  }
  const buddies = people.filter((p) => !p.pending).map((p) => ({ value: p.id, label: p.name }))
  const assigned = people.filter((p) => p.assigned)
  const owed = assigned.filter((p) => !p.pending).reduce((n, p) => n + p.tracks.filter((t) => t.seat === 'ready').length, 0)
  const caught = sp.caught != null && /^\d+$/.test(sp.caught) ? Number(sp.caught) : null

  return (
    <AdminTemplate
      eyebrow="Team"
      icon={GraduationCap}
      title="Team onboarding"
      description="Set each teammate up, then copy their onboarding link and send it yourself. Nothing here emails anyone."
      width="wide"
      actions={
        <span className="flex flex-wrap gap-4">
          <Link href={ONBOARDING_HOME} className="text-body-sm font-semibold text-primary underline-offset-4 hover:underline">My onboarding</Link>
          <Link href="/admin/team" className="text-body-sm font-semibold text-primary underline-offset-4 hover:underline">Open Team</Link>
        </span>
      }
    >
      {caught != null && <p role="status" className="mb-6 rounded-card bg-success-bg p-3 text-body-sm text-text">{caught === 0 ? 'Everyone set up already had every seat.' : `Added ${caught} ${caught === 1 ? 'seat' : 'seats'}.`}</p>}

      {people.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="Nobody is on the Team yet"
          description="Add someone on the Team page first. Then set up their onboarding here."
          action={<Link href="/admin/team" className="font-semibold text-primary hover:underline">Open Team</Link>}
        />
      ) : (
        <>
          <p className="text-body-sm text-muted">
            {assigned.length} of {people.length} set up{built < TRACKS.length ? ` · ${TRACKS.length - built} tracks not built yet` : ''}
          </p>
          <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface px-4">
            {people.map((p) => <Person key={p.id} p={p} me={p.id === admin.profileId} buddies={buddies} suggested={p.buddy ? null : suggestedFor(p.id)} flash={sp.saved === p.id ? 'saved' : sp.linked === p.id ? 'linked' : sp.revoked === p.id ? 'revoked' : sp.error === p.id ? 'error' : null} />)}
          </ul>
          {owed > 0 && (
            <form action={enrollAssignedAction} className="mt-6 flex flex-wrap items-center gap-3 rounded-card border border-border bg-surface p-4">
              <p className="min-w-0 flex-1 text-body-sm text-muted">{owed} {owed === 1 ? 'seat is' : 'seats are'} missing for people already set up (a new track, or they signed up since).</p>
              <input type="hidden" name="run" value="catch-up" />
              <Button type="submit" size="sm" variant="secondary">Catch up enrollments</Button>
            </form>
          )}
        </>
      )}
    </AdminTemplate>
  )
}
