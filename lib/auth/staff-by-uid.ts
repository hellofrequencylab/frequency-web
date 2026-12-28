import { createAdminClient } from '@/lib/supabase/admin'
import { isStaff } from '@/lib/core/roles'

// SEC-077: is the signed-in account (by its auth user id, from the verified claims) a staff account? The
// same two axes as isStaffAccount (lib/auth/staff-account.ts): platform staff by web_role, or a row in
// team_members. proxy.ts calls this only for a server action from a session without aal2 while staff
// two-step codes are on. A failed read answers true (refuse): an action that cannot be checked does not
// run, and the action itself would be reading the same database.
export async function isStaffAuthUser(authUserId: string): Promise<boolean> {
  const db = createAdminClient()
  const { data: profile, error } = await db.from('profiles').select('id, web_role').eq('auth_user_id', authUserId).maybeSingle()
  if (error) return true
  if (!profile) return false
  if (isStaff(profile.web_role as Parameters<typeof isStaff>[0])) return true
  const { data: member, error: teamError } = await db.from('team_members').select('role').eq('profile_id', profile.id).maybeSingle()
  if (teamError) return true
  return !!member?.role
}
