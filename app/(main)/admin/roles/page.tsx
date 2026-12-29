import { Shield } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { FormSection } from '@/components/admin/form-section'
import { ROLE_HIERARCHY, isJanitorOnly, type CommunityRole } from '@/lib/core/roles'
import { RoleBadge } from '@/lib/community-roles'
import { ROLE_META } from '@/lib/roles-meta'
import { getAreaPermissions, readCapabilityOverrides } from '@/lib/permissions'
import { NAV_AREA_DEFAULTS } from '@/lib/nav-areas'
import { RoleManager, type RoleMember } from './role-manager'
import { PermissionGrid } from './permission-grid'
import { CapabilityGrid } from './capability-grid'
import { StaffRoleManager, type StaffMemberRow } from './staff-role-manager'
import { StaffMfaToggle } from './staff-mfa-toggle'
import { staffMfaRequiredFlag } from '@/lib/platform-flags'
import {
  isStaffRole,
  STAFF_ROLES,
  STAFF_DOMAINS,
  staffDomainDefault,
  type Access,
  type StaffDomain,
  type StaffRole,
} from '@/lib/core/staff-roles'

export const metadata = { title: 'Roles and permissions · Admin' }

export const dynamic = 'force-dynamic'

export default async function AdminRolesPage() {
  // Role management: Janitor and Admin (LIVE-3842). Granting the Janitor / Owner role and the staff
  // two-step switch stay with the Janitor alone (checked again in the actions).
  const { webRole } = await requireAdmin('janitor')
  const janitorOnly = isJanitorOnly(webRole)

  const admin = createAdminClient()
  const { data: rows } = await admin
    .from('profiles')
    .select('id, display_name, handle, avatar_url, community_role, current_season_zaps')
    .eq('is_system', false)
    .order('current_season_zaps', { ascending: false, nullsFirst: false })
    .limit(300)

  const permissions = await getAreaPermissions()
  const capabilityOverrides = await readCapabilityOverrides() // SEC-058: never edit a grid we could not read
  const staffMfaRequired = await staffMfaRequiredFlag()

  // The ADR-127 CAPS matrix as a dense role → domain → access map (the grid's defaults).
  const capabilityDefaults = STAFF_ROLES.reduce((acc, role) => {
    acc[role] = STAFF_DOMAINS.reduce((row, domain) => {
      row[domain] = staffDomainDefault(role, domain)
      return row
    }, {} as Record<StaffDomain, Access>)
    return acc
  }, {} as Record<StaffRole, Record<StaffDomain, Access>>)

  // Current team / operations members (ADR-127). team_members is untyped in the
  // generated types, so query through an untyped handle.
  const db = admin
  const { data: teamRows } = await db
    .from('team_members')
    .select('role, profile:profiles!profile_id ( id, display_name, handle, avatar_url )')
    .order('created_at', { ascending: true })

  const teamMembers: StaffMemberRow[] = ((teamRows ?? []) as unknown as Array<{
    role: string
    profile: { id: string; display_name: string | null; handle: string | null; avatar_url: string | null } | null
  }>)
    .filter((r) => r.profile && isStaffRole(r.role))
    .map((r) => ({
      profileId: r.profile!.id,
      displayName: r.profile!.display_name ?? 'Unnamed',
      handle: r.profile!.handle ?? '',
      avatarUrl: r.profile!.avatar_url ?? null,
      role: r.role as StaffMemberRow['role'],
    }))

  const members: RoleMember[] = (rows ?? []).map((m) => ({
    id: m.id as string,
    displayName: (m.display_name as string) ?? 'Unnamed',
    handle: (m.handle as string) ?? '',
    avatarUrl: (m.avatar_url as string) ?? null,
    role: ((m.community_role as CommunityRole) ?? 'member'),
    zaps: (m.current_season_zaps as number) ?? 0,
  }))

  const counts = ROLE_HIERARCHY.reduce<Record<CommunityRole, number>>((acc, r) => {
    acc[r] = members.filter((m) => m.role === r).length
    return acc
  }, {} as Record<CommunityRole, number>)

  return (
    <AdminTemplate
      title="Roles & permissions"
      eyebrow="Platform"
      icon={Shield}
      description="Assign roles, spot members ready to advance, and see what each role unlocks."
      width="default"
    >
      <FormSection
        title="Two-step codes for staff"
        description="When on, staff must enter a code from an authenticator app before opening admin. Off by default."
      >
        {janitorOnly ? (
          <StaffMfaToggle required={staffMfaRequired} />
        ) : (
          <p className="text-body-sm text-muted">
            {staffMfaRequired ? 'Required' : 'Off'}. Only the Janitor can change this.
          </p>
        )}
      </FormSection>

      <FormSection
        title="The ladder"
        description="The community trust roles and how many members hold each. Roles unlock as members earn their way up the ladder."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {ROLE_HIERARCHY.map((r) => {
            const RoleIcon = ROLE_META[r].Icon
            return (
              <div key={r} className="rounded-card border border-border bg-canvas/40 p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-control bg-surface-elevated text-muted">
                      <RoleIcon className="h-4 w-4" aria-hidden />
                    </span>
                    <RoleBadge role={r} size="lg" />
                  </div>
                  <span className="text-body-sm font-semibold tabular-nums text-muted">{counts[r]}</span>
                </div>
                <p className="mt-2 text-meta leading-relaxed text-muted">{ROLE_META[r].blurb}</p>
              </div>
            )
          })}
        </div>
      </FormSection>

      <FormSection
        title="Community roles"
        description="Assign a community role to any member. Promotions unlock that role's tools and assign its training Journey."
      >
        <RoleManager members={members} />
      </FormSection>

      <FormSection
        title="Staff roles"
        description="The operations team and the capability domain each staff role holds (ADR-127)."
      >
        <StaffRoleManager members={teamMembers} />
      </FormSection>

      <FormSection
        title="Area permissions"
        description="Which nav areas each role can reach. Overrides layer on top of the defaults."
      >
        <PermissionGrid initial={permissions} defaults={NAV_AREA_DEFAULTS} />
      </FormSection>

      <FormSection
        title="Capability matrix"
        description="The fine-grained staff capabilities per domain. Overrides layer on top of the CAPS defaults."
      >
        <CapabilityGrid defaults={capabilityDefaults} initial={capabilityOverrides} />
      </FormSection>
    </AdminTemplate>
  )
}
