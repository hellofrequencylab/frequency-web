'use server'

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { NAV_AREA_DEFAULTS, ACCESS_LEVELS, type NavAccess } from '@/lib/nav-areas'
import { asWebRole, isJanitor, isJanitorOnly, type WebRole } from '@/lib/core/roles'
import { logAdminAction } from '@/lib/admin/audit'
import { callerMayWriteRoles } from '@/lib/admin/roles-gate'
import {
  STAFF_ROLES,
  STAFF_DOMAINS,
  ACCESS_LEVELS as STAFF_ACCESS_LEVELS,
  staffDomainDefault,
  type Access,
  type StaffDomain,
  type StaffRole,
} from '@/lib/core/staff-roles'
import { z } from 'zod'
import { parseInput, uuid, requiredText } from '@/lib/validation'

const staffRole = z.enum(STAFF_ROLES as [StaffRole, ...StaffRole[]])
const navAccess = z.enum(ACCESS_LEVELS as [NavAccess, ...NavAccess[]])
const staffAccess = z.enum(STAFF_ACCESS_LEVELS as [Access, ...Access[]])
const staffDomain = z.enum(STAFF_DOMAINS as [StaffDomain, ...StaffDomain[]])

// Editing the permission grid: Janitor and Admin (LIVE-3842, owner 2026-12-14). The nav floor never
// rises above the Janitor, so no area setting can lock the Janitor out.
export async function setAreaPermission(areaKey: string, minRole: NavAccess) {
  const caller = await getCallerProfile()
  if (!caller || !isJanitor(caller.webRole) || !(await callerMayWriteRoles(caller))) throw new Error('Unauthorized')

  const parsed = parseInput(z.object({ areaKey: requiredText('Unknown area'), minRole: navAccess }), {
    areaKey,
    minRole,
  })
  if (!(parsed.areaKey in NAV_AREA_DEFAULTS)) throw new Error('Unknown area')

  const db = createAdminClient()
  const { error } = await db
    .from('area_permissions')
    .upsert(
      { area_key: parsed.areaKey, min_role: parsed.minRole, updated_at: new Date().toISOString(), updated_by: caller.id },
      { onConflict: 'area_key' },
    )
  if (error) throw new Error(error.message)

  // The menu is built in the authed layout — revalidate it everywhere.
  revalidatePath('/', 'layout')
}

// ── Staff / operations roles (ADR-127, team_members axis) ─────────────────────
// Assigning the business/operations roles — janitor only (the keys-to-the-keys).

/** Keep the coarse web_role in step with the staff Admin tier (ADR-223: staff admin ⇒
 *  web_role 'admin'). Without it a staff Admin grant left web_role 'none', so every
 *  `isStaff(webRole)` gate still refused them (LIVE-3820). Executive Admin (janitor) and
 *  Platform moderator are never touched from here. */
async function syncSiteAdminWebRole(
  db: ReturnType<typeof createAdminClient>,
  profileId: string,
  role: StaffRole | null,
): Promise<void> {
  const { data } = await db.from('profiles').select('web_role').eq('id', profileId).maybeSingle()
  const current = asWebRole((data as { web_role?: string | null } | null)?.web_role)
  if (current === 'janitor') return
  const next = role === 'admin' ? 'admin' : current === 'admin' ? 'none' : current
  if (next === current) return
  const { error } = await db.from('profiles').update({ web_role: next }).eq('id', profileId)
  if (error) throw new Error(error.message)
}

// LIVE-3842 (owner 2026-12-14): Admin gets the same role settings as the Janitor EXCEPT the top
// role. Only the Janitor may grant the Owner (Janitor) staff role, or change / remove the staff role
// of someone who is already Owner or Janitor, so an Admin can never hand out the top keys or lock
// the Janitor out. Returns an error line (or null when the change may go ahead) plus, for a non-Janitor
// caller, the team role it checked, so the write can be bound to it (SEC-073).
async function topRoleRefusal(
  db: ReturnType<typeof createAdminClient>,
  callerWebRole: WebRole,
  profileId: string,
  role: StaffRole | null,
): Promise<{ refusal: string | null; expect: { teamRole: string | null } | null }> {
  if (isJanitorOnly(callerWebRole)) return { refusal: null, expect: null }
  if (role === 'owner') return { refusal: 'Only the Janitor can grant the Owner role.', expect: null }
  const [{ data: prof }, { data: team }] = await Promise.all([
    db.from('profiles').select('web_role').eq('id', profileId).maybeSingle(),
    db.from('team_members').select('role').eq('profile_id', profileId).maybeSingle(),
  ])
  const web = asWebRole((prof as { web_role?: string | null } | null)?.web_role)
  const current = (team as { role?: string | null } | null)?.role ?? null
  if (web === 'janitor' || current === 'owner') return { refusal: 'Only the Janitor can change the Janitor\'s role.', expect: null }
  return { refusal: null, expect: { teamRole: current } }
}

const CHANGED_MEANWHILE = 'Their role changed while you were editing it. Refresh and try again.'

/**
 * Write the staff role. A Janitor writes outright. Anyone else writes ONLY while the team row still holds
 * the role topRoleRefusal checked (SEC-073): the check and the write used to be separate requests, so a
 * Janitor making someone Owner in between had that Owner grant overwritten or removed by an Admin. Now
 * that write matches no row and is refused. A first grant inserts, and a row that appeared meanwhile is
 * a unique-key conflict, refused the same way. Returns an error line, or null on success.
 */
async function writeStaffRole(
  db: ReturnType<typeof createAdminClient>,
  profileId: string,
  role: StaffRole | null,
  expect: { teamRole: string | null } | null,
): Promise<string | null> {
  if (!expect) {
    const { error } = role === null
      ? await db.from('team_members').delete().eq('profile_id', profileId)
      : await db.from('team_members').upsert({ profile_id: profileId, role }, { onConflict: 'profile_id' })
    return error ? error.message : null
  }
  if (expect.teamRole === null) {
    if (role === null) return null
    const { error } = await db.from('team_members').insert({ profile_id: profileId, role })
    if (!error) return null
    return (error as { code?: string }).code === '23505' ? CHANGED_MEANWHILE : error.message
  }
  const { data, error } = role === null
    ? await db.from('team_members').delete().eq('profile_id', profileId).eq('role', expect.teamRole).select('profile_id')
    : await db.from('team_members').update({ role }).eq('profile_id', profileId).eq('role', expect.teamRole).select('profile_id')
  if (error) return error.message
  return Array.isArray(data) && data.length > 0 ? null : CHANGED_MEANWHILE
}

/** Set or clear (role=null) a member's staff role. */
export async function setStaffRole(profileId: string, role: StaffRole | null) {
  const caller = await getCallerProfile()
  if (!caller || !isJanitor(caller.webRole) || !(await callerMayWriteRoles(caller))) throw new Error('Unauthorized')

  const parsed = parseInput(z.object({ profileId: uuid, role: staffRole.nullable() }), {
    profileId,
    role,
  })

  const db = createAdminClient()
  const { refusal, expect } = await topRoleRefusal(db, caller.webRole, parsed.profileId, parsed.role)
  if (refusal) throw new Error(refusal)
  const writeError = await writeStaffRole(db, parsed.profileId, parsed.role, expect)
  if (writeError) throw new Error(writeError)
  await syncSiteAdminWebRole(db, parsed.profileId, parsed.role)
  await logAdminAction({ actorId: caller.id, action: 'staff_role.set', targetType: 'profile', targetId: parsed.profileId, detail: { role: parsed.role } })
  revalidatePath('/', 'layout')
}

/** Add a member to the team by @handle, at `role`. */
export async function addStaffMember(handle: string, role: StaffRole): Promise<{ ok: boolean; error?: string }> {
  const caller = await getCallerProfile()
  if (!caller || !isJanitor(caller.webRole) || !(await callerMayWriteRoles(caller))) return { ok: false, error: 'Unauthorized' }

  let parsed: { handle: string; role: StaffRole }
  try {
    parsed = parseInput(z.object({ handle: requiredText('Enter a member @handle.'), role: staffRole }), {
      handle,
      role,
    })
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Invalid input' }
  }

  const h = parsed.handle.trim().replace(/^@/, '')
  if (!h) return { ok: false, error: 'Enter a member @handle.' }

  const db = createAdminClient()
  const { data: prof } = await db.from('profiles').select('id').eq('handle', h).maybeSingle()
  if (!prof?.id) return { ok: false, error: `No member found for @${h}.` }
  const { refusal, expect } = await topRoleRefusal(db, caller.webRole, prof.id as string, parsed.role)
  if (refusal) return { ok: false, error: refusal }

  const writeError = await writeStaffRole(db, prof.id as string, parsed.role, expect)
  if (writeError) return { ok: false, error: writeError }
  try {
    await syncSiteAdminWebRole(db, prof.id as string, parsed.role)
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Could not set site admin.' }
  }
  await logAdminAction({ actorId: caller.id, action: 'staff_role.set', targetType: 'profile', targetId: prof.id as string, detail: { role: parsed.role } })

  revalidatePath('/', 'layout')
  return { ok: true }
}

// ── Per-FUNCTION (capability) permission grid (P1.7, ADR-222) ─────────────────
// Owner-editable matrix at the (staff_role × capability domain) granularity. As
// sensitive as the route-level grid above: Janitor and Admin (LIVE-3842), but only the Janitor may
// change the Owner row, so an Admin can never narrow the Janitor's own keys.
// Setting a cell back to its CODE DEFAULT removes the override row (so the table
// stays a sparse OVERRIDE store and "no override == today" holds).
export async function setCapabilityPermission(role: StaffRole, domain: StaffDomain, access: Access) {
  const caller = await getCallerProfile()
  if (!caller || !isJanitor(caller.webRole) || !(await callerMayWriteRoles(caller))) throw new Error('Unauthorized')

  const parsed = parseInput(z.object({ role: staffRole, domain: staffDomain, access: staffAccess }), {
    role,
    domain,
    access,
  })
  if (parsed.role === 'owner' && !isJanitorOnly(caller.webRole)) throw new Error('Only the Janitor can change the Owner row.')
  // SEC-080 (ADR-2050): the Admin row is the grid a Site Admin follows, so only the Janitor sets it.
  if (parsed.role === 'admin' && !isJanitorOnly(caller.webRole)) throw new Error('Only the Janitor can change the Admin row.')

  const db = createAdminClient()

  // Back to default ⇒ delete the override (keep the store sparse + behavior-preserving).
  if (parsed.access === staffDomainDefault(parsed.role, parsed.domain)) {
    const { error } = await db
      .from('capability_permissions')
      .delete()
      .eq('role', parsed.role)
      .eq('domain', parsed.domain)
    if (error) throw new Error(error.message)
  } else {
    const { error } = await db
      .from('capability_permissions')
      .upsert(
        { role: parsed.role, domain: parsed.domain, access: parsed.access, updated_at: new Date().toISOString(), updated_by: caller.id },
        { onConflict: 'role,domain' },
      )
    if (error) throw new Error(error.message)
  }

  // The capability gate is read in the authed layout / admin guards — revalidate.
  revalidatePath('/', 'layout')
}
