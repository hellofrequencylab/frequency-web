import { notFound } from 'next/navigation'
import Link from 'next/link'
import { BadgeCheck, Briefcase, CalendarClock, ChevronRight, DoorOpen, Eye, GraduationCap, HeartHandshake, Mail, QrCode, Settings, Ticket, Users } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { getSpaceById } from '@/lib/spaces/store'
import { spaceManageHref } from '@/lib/spaces/types'
import { listThemes } from '@/lib/theme/server/admin-themes'
import { createAdminClient } from '@/lib/supabase/admin'
import { listSpaceMembers } from '@/lib/spaces/membership'
import { SpaceBrandEditor, type SkinOption } from '@/components/admin/spaces/space-brand-editor'
import {
  functionsForType,
  spaceFunctionEnabled,
  spaceFunctionMinRole,
} from '@/lib/spaces/functions'
import { FunctionGrid, type FunctionRow } from '@/components/admin/spaces/function-grid'
import { SpaceLifecyclePanel, type OwnerCandidate } from '@/components/admin/spaces/space-lifecycle-panel'
import { ManualAgreementPanel } from '@/components/admin/spaces/manual-agreement-panel'
import { SpacePlanPanel } from '@/components/admin/spaces/space-plan-panel'
import { SpaceDirectoryPanel } from '@/components/admin/spaces/space-directory-panel'
import { readDirectoryFeatured } from '@/lib/spaces/discovery'
import { activeAgreementForSpace } from '@/lib/billing/manual-agreements'
import {
  BetaPriceGrantPanel,
  type BetaPriceGrantState,
} from '@/components/admin/spaces/beta-price-grant-panel'
import { readSpaceBetaPriceGrant } from '@/lib/billing/space-beta-grant'

export const metadata = { title: 'Space · Admin' }

export const dynamic = 'force-dynamic'

// The per-Space branding editor route (docs/SPACES.md). Janitor-gated. Loads the Space and
// the set of assignable skins — the built-in code skins plus every ACTIVE skin theme from the
// themes registry — and hands them to the client editor. If the Space is missing, 404.
//
// It ALSO renders a "Preview owner back-end" section: a janitor (Executive Admin) can open any
// Space's owner surfaces read-only, to see exactly what the owner sees. It mirrors the owner CONSOLE
// (app/(main)/spaces/[slug]/manage/page.tsx) — the live /spaces/[slug]/settings hub is now just a bare
// redirect to /manage — so the preview reflects the per-type surfaces the owner actually manages plus
// the universal four every type gets (Members, QR codes, CRM, Email). Those surfaces gate their render
// on canManage || staffViewing and keep every write on canEditProfile, so the preview is view-only.

/** One preview link into a Space's owner back-end (icon tile + label + one-line note). */
function PreviewLink({
  href,
  icon: Icon,
  title,
  description,
}: {
  href: string
  icon: typeof Eye
  title: string
  description: string
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-card border border-border bg-surface p-4 lift-1 transition-colors hover:border-border-strong hover:bg-surface-elevated"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-bg text-primary-strong">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-body-sm font-semibold text-text">{title}</span>
        <span className="block text-meta text-muted">{description}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
    </Link>
  )
}
/** Resolve display name + handle for a set of profile ids (best-effort, empty map on error). */
async function resolveProfileNames(
  ids: string[],
): Promise<Map<string, { name: string; handle: string | null }>> {
  const out = new Map<string, { name: string; handle: string | null }>()
  const unique = [...new Set(ids.filter(Boolean))]
  if (unique.length === 0) return out
  try {
    const { data } = await createAdminClient()
      .from('profiles')
      .select('id, display_name, handle')
      .in('id', unique)
    for (const r of (data ?? []) as { id: string; display_name: string | null; handle: string | null }[]) {
      out.set(r.id, { name: r.display_name ?? 'Member', handle: r.handle })
    }
  } catch {
    /* best-effort: the picker degrades to ids it could not resolve */
  }
  return out
}

export default async function SpaceBrandEditorPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin('janitor')
  const { id } = await params

  const [space, themes] = await Promise.all([getSpaceById(id), listThemes().catch(() => [])])
  if (!space) notFound()

  // Built-in code skins (app/globals.css) are always assignable; active skin themes layer on.
  const builtins: SkinOption[] = [
    { slug: 'default', name: 'Default (built-in)' },
    { slug: 'midnight', name: 'Nocturne (built-in)' },
  ]
  const dbSkins: SkinOption[] = themes
    .filter((t) => t.kind === 'skin' && t.status === 'active')
    .map((t) => ({ slug: t.slug, name: t.name }))
  // De-dupe by slug (a built-in mirrored as a DB row keeps the DB name once).
  const seen = new Set(builtins.map((o) => o.slug))
  const skins: SkinOption[] = [...builtins, ...dbSkins.filter((o) => !seen.has(o.slug))]

  // The root Space serves the app itself; it has no public /spaces/<slug> profile or owner back-end,
  // so the preview section only renders for tenant Spaces.
  const hasOwnerBackEnd = space.type !== 'root'

  // Lifecycle + ownership oversight (EM1-6). The owner picker offers the Space's MEMBERS (ownership
  // moves to one of them); the current owner is shown alongside. Resolve every relevant profile name
  // in one query. The current owner is included in the lookup even when they have no member row.
  const members = hasOwnerBackEnd ? await listSpaceMembers(space.id) : []
  // The MANUAL BILLING agreement (ADR-872): the off-Stripe cash/check deal on file, if any.
  const manualAgreement = hasOwnerBackEnd ? await activeAgreementForSpace(space.id) : null
  // The PRIVATE BETA PRICE GRANT (ADR-1061): does this Space check out at the closed beta rate? Its
  // own request, never a column on another select — the column ships in a proposal migration the
  // owner applies by hand, and an undeployed column would fail the whole request with 42703. The
  // reader reports that case as `unavailable` so the panel can print the instruction instead of a
  // toggle that cannot write.
  const betaGrantRead = hasOwnerBackEnd
    ? await readSpaceBetaPriceGrant(space.id)
    : ({ kind: 'unavailable', reason: 'not_found', message: '' } as const)
  const nameIds = [
    ...members.map((m) => m.profileId),
    ...(space.ownerProfileId ? [space.ownerProfileId] : []),
    ...(betaGrantRead.kind === 'ok' && betaGrantRead.grant.grantedBy ? [betaGrantRead.grant.grantedBy] : []),
  ]
  const names = hasOwnerBackEnd ? await resolveProfileNames(nameIds) : new Map()
  const ownerName = space.ownerProfileId ? names.get(space.ownerProfileId)?.name ?? null : null
  // Candidates: active/invited members, newest first (listSpaceMembers order), de-duped, excluding the
  // current owner (no self-transfer). One row per member with their resolved name + space role.
  const candidates: OwnerCandidate[] = members
    .filter((m) => m.profileId !== space.ownerProfileId)
    .map((m) => {
      const n = names.get(m.profileId)
      return {
        profileId: m.profileId,
        name: n?.name ?? 'Member',
        handle: n?.handle ?? null,
        role: m.role,
      }
    })

  const betaGrantState: BetaPriceGrantState =
    betaGrantRead.kind === 'ok'
      ? {
          kind: 'ok',
          granted: betaGrantRead.grant.granted,
          grantedAt: betaGrantRead.grant.grantedAt,
          grantedByName: betaGrantRead.grant.grantedBy
            ? names.get(betaGrantRead.grant.grantedBy)?.name ?? null
            : null,
        }
      : { kind: 'unavailable', message: betaGrantRead.message }

  // The "Features and access" grid rows: every function this Space type offers, seeded with its current
  // resolved on/off + min-role (override merged over the code default). Pure resolution off the Space's
  // entitlements + feature_roles blobs (lib/spaces/functions.ts).
  const functionRows: FunctionRow[] = functionsForType(space.type).map((fn) => ({
    key: fn.key,
    label: fn.label,
    description: fn.description,
    planGated: fn.entitlement !== null,
    enabled: spaceFunctionEnabled(space, fn),
    minRole: spaceFunctionMinRole(space, fn.key) ?? fn.defaultMinRole,
    defaultMinRole: fn.defaultMinRole,
  }))

  return (
    <AdminTemplate
      title={space.brandName || space.name}
      eyebrow="Operations · Tenancy"
      description={`Set the theme and brand for the “${space.name}” Space (/${space.slug}).`}
      width="narrow"
      back={{ href: '/admin/spaces', label: 'Spaces' }}
    >
      <SpaceBrandEditor space={space} skins={skins} />
      {hasOwnerBackEnd && (
        <AdminSection
          title="Lifecycle and ownership"
          description="Suspend, archive, or reactivate this space, or hand it to a new owner. Every action here is recorded in the audit log."
        >
          <SpaceLifecyclePanel
            spaceId={space.id}
            spaceName={space.brandName || space.name}
            status={space.status}
            ownerName={ownerName}
            candidates={candidates}
          />
        </AdminSection>
      )}
      {hasOwnerBackEnd && functionRows.length > 0 && (
        <AdminSection
          title="Features and access"
          description="Turn the tools this space uses on or off, and set the lowest role that can use each one. An operator switch beats the plan."
        >
          <FunctionGrid spaceId={space.id} rows={functionRows} />
        </AdminSection>
      )}
      {hasOwnerBackEnd && (
        <AdminSection
          title="Plan"
          description="Set the plan this space is on. Use it for a deal closed off Stripe or a plan Frequency is giving a community (The Group's Network, for example); a Space that checks out sets its own plan."
        >
          <SpacePlanPanel spaceId={space.id} plan={space.plan ?? null} />
        </AdminSection>
      )}
      {hasOwnerBackEnd && (
        <AdminSection
          title="Directory"
          description="Pick the spaces that lead the Business Spaces directory. Featured spaces sit in their own row above the full list."
        >
          <SpaceDirectoryPanel spaceId={space.id} featured={readDirectoryFeatured(space.preferences)} />
        </AdminSection>
      )}
      {hasOwnerBackEnd && (
        <AdminSection
          title="Manual billing"
          description="Record an off-Stripe deal (cash, check, or transfer) at its locked rate, and record each renewal payment. Renewal reminders send automatically at 30 days out, 7 days out, and past due. The plan itself is set separately; this is the money record."
        >
          <ManualAgreementPanel
            spaceId={space.id}
            agreement={
              manualAgreement
                ? {
                    plan: manualAgreement.plan,
                    interval: manualAgreement.interval,
                    amountCents: manualAgreement.amountCents,
                    method: manualAgreement.method,
                    label: manualAgreement.label,
                    startedAt: manualAgreement.startedAt,
                    paidThrough: manualAgreement.paidThrough,
                  }
                : null
            }
          />
        </AdminSection>
      )}
      {hasOwnerBackEnd && (
        <AdminSection
          title="Beta price grant"
          description="Let this space check out at the older beta rate instead of the published price. Private: the pricing page keeps showing regular pricing to everyone, and nothing here is advertised. Once they subscribe, the price they paid is locked in and this switch no longer applies."
        >
          <BetaPriceGrantPanel spaceId={space.id} state={betaGrantState} />
        </AdminSection>
      )}
      {hasOwnerBackEnd && (
        <AdminSection
          title="Preview owner back-end"
          description="Open this Space's owner surfaces read-only, exactly as the owner sees them. Changes are disabled in preview."
        >
          {/* After the ADR-552 collapse every commerce surface is UNIVERSAL (every function applies to
              every type). The two public types just lead with a different set: a Business previews the
              booking / membership / ticketing / check-in surfaces, a Nonprofit the donations + enrollment
              surfaces. Read the owner console for the live source-of-truth gating. */}
          <div className="space-y-3">
            <PreviewLink
              href={spaceManageHref(space.type, space.slug)}
              icon={Settings}
              title="Manage hub"
              description="The owner's settings hub: profile, brand, and visibility."
            />
            {space.type === 'business' && (
              <>
                <PreviewLink
                  href={`/spaces/${space.slug}/settings/offerings#availability`}
                  icon={CalendarClock}
                  title="Availability and bookings"
                  description="The weekly booking windows and the owner's calendar."
                />
                <PreviewLink
                  href={`/spaces/${space.slug}/settings/offerings#memberships`}
                  icon={BadgeCheck}
                  title="Memberships"
                  description="The membership tiers and who has joined."
                />
                <PreviewLink
                  href={`/spaces/${space.slug}/settings/offerings#tickets`}
                  icon={Ticket}
                  title="Tickets"
                  description="The free or RSVP ticket tiers and who has reserved a spot."
                />
                <PreviewLink
                  href={`/spaces/${space.slug}/settings/offerings#checkin`}
                  icon={DoorOpen}
                  title="Check in"
                  description="The door code and the live roster of who checked in."
                />
              </>
            )}
            {space.type === 'nonprofit' && (
              <>
                <PreviewLink
                  href={`/spaces/${space.slug}/settings/offerings#donations`}
                  icon={HeartHandshake}
                  title="Donations"
                  description="The fund, its description, and the suggested amounts members can pick."
                />
                <PreviewLink
                  href={`/spaces/${space.slug}/settings/enroll`}
                  icon={GraduationCap}
                  title="Enrollment"
                  description="The program definition and who has enrolled."
                />
              </>
            )}
            {/* The universal four every Space type composes (Members, QR, CRM, Email). */}
            <PreviewLink
              href={`/spaces/${space.slug}/settings/members`}
              icon={Users}
              title="Members"
              description="Who is on the team and the role each one holds."
            />
            <PreviewLink
              href={`/spaces/${space.slug}/settings/qr`}
              icon={QrCode}
              title="QR codes"
              description="The codes for this space and the landing pages they open to."
            />
            <PreviewLink
              href={`/spaces/${space.slug}/crm`}
              icon={Briefcase}
              title="CRM"
              description="The pipeline, contacts, and private notes the owner keeps."
            />
            <PreviewLink
              href={`/spaces/${space.slug}/settings/email`}
              icon={Mail}
              title="Email"
              description="The campaigns the owner writes, schedules, and sends."
            />
            <PreviewLink
              href={`/spaces/${space.slug}`}
              icon={Eye}
              title="View live profile"
              description="The public profile members see."
            />
          </div>
        </AdminSection>
      )}
    </AdminTemplate>
  )
}
