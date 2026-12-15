import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { log } from '@/lib/log'
import { listSpaceMembers } from '@/lib/spaces/membership'

// COLLABORATORS ON A PROJECT (SCAN-1411, ADR-2001): space_plan_members, read and written on the
// CALLER's session, so the table's own RLS (20270346710000) is the lock: the host team reads and
// writes, an accepted guest reads. FAIL-SAFE on every read: a missing table (the deploy lands before
// the migration is applied) or any error reads as nobody, never a broken drawer.

/** The profile ids on a project, oldest first. [] on any error. */
export async function listPlanMemberIds(planId: string): Promise<string[]> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('space_plan_members')
      .select('profile_id, created_at')
      .eq('plan_id', planId)
      .order('created_at', { ascending: true })
    if (error) {
      log.warn('plan.members.read_failed', { planId, code: error.code })
      return []
    }
    return ((data ?? []) as { profile_id: string }[]).map((r) => r.profile_id)
  } catch {
    return []
  }
}

/** Put a person on a project, or take them off. True when the table took the write. */
export async function setPlanMember(planId: string, profileId: string, on: boolean, actorProfileId: string): Promise<boolean> {
  try {
    const supabase = await createClient()
    const { error } = on
      ? await supabase
          .from('space_plan_members')
          .upsert({ plan_id: planId, profile_id: profileId, added_by: actorProfileId }, { onConflict: 'plan_id,profile_id', ignoreDuplicates: true })
      : await supabase.from('space_plan_members').delete().eq('plan_id', planId).eq('profile_id', profileId)
    if (error) {
      log.warn('plan.members.write_failed', { planId, on, code: error.code })
      return false
    }
    return true
  } catch {
    return false
  }
}

/**
 * A COLLABORATOR HANDED A TO-DO JOINS ITS PROJECT (Projects redesign build brief, step 2). A Collaborator
 * (the Space's `viewer` seat) sees only the projects they are on, so a to-do handed to one would be
 * invisible to the person meant to do it. Anyone else on the team already reads the project, and gets no
 * row. Returns true when a row was written.
 */
export async function addCollaboratorAssignee(spaceId: string, planId: string, assigneeProfileId: string, actorProfileId: string): Promise<boolean> {
  try {
    const seat = (await listSpaceMembers(spaceId)).find((m) => m.profileId === assigneeProfileId && m.status === 'active')
    if (seat?.role !== 'viewer') return false
    return await setPlanMember(planId, assigneeProfileId, true, actorProfileId)
  } catch {
    return false
  }
}
