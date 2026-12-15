'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCachedViewerProfile } from '@/lib/auth'
import { asWebRole, isStaff } from '@/lib/core/roles'
import { DEFAULT_SPACE_SKIN } from '@/lib/spaces/profile-config'
import { addSpaceMember } from '@/lib/spaces/membership'
import { finishSpaceBirth, spaceBirthConfig } from '@/lib/spaces/provision-core'
import { setSpaceBetaTools } from '@/lib/pricing/space-bundle'
import { briefError, log } from '@/lib/log'
import { SANDBOX_COLUMN, sandboxSlug } from './sandbox'
import { clearSandboxSeed, readSandboxSeed, seedSandbox } from './sandbox-seed'

// "MAKE MY SANDBOX" (LIVE-3783, task A7 of team onboarding). One private practice Space per teammate, owned by
// them, slug sandbox-<handle>, spaces.is_sandbox = true, seeded with example.test fakes (./sandbox-seed.ts).
// Owner rulings 2026-12-14: one each, private, sends rewritten to the owner, money and outside services off
// (lib/spaces/sandbox-guard.ts), archived 90 days after onboarding is done. Onboarding never sends email, and
// nothing here does: making a sandbox writes rows, nothing else.
//
// Who may: a person with the `team` member tag, or platform staff. Both calls return { ok, slug?, error? } and are
// safe to tap twice: make returns the sandbox that exists (seeding it if it never was), reset removes exactly the
// seeded rows and seeds them fresh, leaving the teammate's own practice work alone.

type SandboxResult = { ok: true; slug: string } | { ok: false; error: string }

const NOT_TEAM = 'Sandboxes are for people on the Frequency team.'
const NO_HANDLE = 'Your profile needs a handle first. Set one in Settings, then try again.'
const TAKEN = 'Another Space already uses your sandbox name. Ask the Janitor to sort it out.'
const FAILED = 'Your sandbox could not be made just now. Try again in a minute.'

type Db = ReturnType<typeof createAdminClient>
type Loose = {
  select: (c: string) => { eq: (c: string, v: unknown) => { maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: unknown }> } }
  insert: (v: Record<string, unknown>) => { select: (c: string) => { maybeSingle: () => Promise<{ data: { id: string } | null; error: { code?: string } | null }> } }
}
const spaces = (db: Db) => (db as unknown as { from: (t: string) => Loose }).from('spaces')

/** The signed-in teammate (team tag or staff) with a handle, or the refusal sentence. */
async function teammate(db: Db): Promise<{ id: string; handle: string; name: string } | { error: string }> {
  const viewer = await getCachedViewerProfile()
  if (!viewer?.id) return { error: 'Sign in first.' }
  if (!isStaff(asWebRole(viewer.web_role))) {
    const { data } = await db.from('member_tags').select('profile_id').eq('profile_id', viewer.id).eq('tag_key', 'team').is('expires_at', null).limit(1)
    if (!data?.length) return { error: NOT_TEAM }
  }
  const handle = (viewer.handle ?? '').trim()
  if (!handle) return { error: NO_HANDLE }
  return { id: viewer.id, handle, name: (viewer.display_name ?? '').trim() }
}

/** The caller's sandbox row by slug, or null. A row owned by someone else, or not a sandbox, is TAKEN. */
async function existing(db: Db, slug: string, ownerId: string): Promise<{ id: string; preferences: unknown } | null | 'taken'> {
  const { data, error } = await spaces(db).select(`id, owner_profile_id, preferences, ${SANDBOX_COLUMN}`).eq('slug', slug).maybeSingle()
  if (error) throw new Error(briefError(error))
  if (!data) return null
  if (data.owner_profile_id !== ownerId || data[SANDBOX_COLUMN] !== true) return 'taken'
  return { id: String(data.id), preferences: data.preferences }
}

async function rootEntityId(db: Db): Promise<string | null> {
  const { data } = await spaces(db).select('entity_id').eq('type', 'root').maybeSingle()
  return typeof data?.entity_id === 'string' ? data.entity_id : null
}

/** Make the caller's sandbox, or hand back the one they have. Idempotent. */
export async function makeMySandbox(): Promise<SandboxResult> {
  return make(false)
}

async function make(retried: boolean): Promise<SandboxResult> {
  const db = createAdminClient()
  const who = await teammate(db)
  if ('error' in who) return { ok: false, error: who.error }
  const slug = sandboxSlug(who.handle)
  try {
    const found = await existing(db, slug, who.id)
    if (found === 'taken') return { ok: false, error: TAKEN }
    if (found) {
      if (!readSandboxSeed(found.preferences)) await seedSandbox({ id: found.id, slug }, who.id)
      return { ok: true, slug }
    }

    const entityId = await rootEntityId(db)
    if (!entityId) return { ok: false, error: FAILED }
    const birth = await spaceBirthConfig('business')
    const first = who.name.split(/\s+/)[0] || who.handle
    const name = `${first}'s Sandbox`
    const { data, error } = await spaces(db)
      .insert({
        slug,
        name,
        brand_name: name,
        type: 'business',
        status: 'active',
        entity_id: entityId,
        skin: DEFAULT_SPACE_SKIN,
        // Private and off the network: a sandbox is never listed, followed, or counted.
        visibility: 'private',
        network_connected: false,
        plan: 'free',
        // Every tool to practise on (staff comp level, LIVE-822); money stays refused by the sandbox guard.
        limits_waived: true,
        [SANDBOX_COLUMN]: true,
        entitlements: birth.entitlements,
        feature_roles: birth.featureRoles,
        owner_profile_id: who.id,
        mode_variant: birth.modeVariant,
        ...(Object.keys(birth.preferences).length ? { preferences: birth.preferences } : {}),
      })
      .select('id')
      .maybeSingle()
    // A second tap raced this one: look again once and hand back theirs.
    if (error?.code === '23505' && !retried) return make(true)
    if (error || !data?.id) throw new Error(briefError(error))

    await addSpaceMember({ spaceId: data.id, profileId: who.id, role: 'admin', status: 'active' })
    await finishSpaceBirth(data.id, 'business', birth)
    await setSpaceBetaTools(data.id)
    await seedSandbox({ id: data.id, slug }, who.id)
    revalidatePath('/team/onboarding')
    return { ok: true, slug }
  } catch (err) {
    log.warn('sandbox.make_failed', { profileId: who.id, error: briefError(err) })
    return { ok: false, error: FAILED }
  }
}

/** Put the seeded fakes back as they started. The teammate's own practice work stays. */
export async function resetMySandbox(): Promise<SandboxResult> {
  const db = createAdminClient()
  const who = await teammate(db)
  if ('error' in who) return { ok: false, error: who.error }
  const slug = sandboxSlug(who.handle)
  try {
    const found = await existing(db, slug, who.id)
    if (found === 'taken') return { ok: false, error: TAKEN }
    if (!found) return make(false)
    const seeded = readSandboxSeed(found.preferences)
    if (seeded) await clearSandboxSeed(found.id, seeded)
    await seedSandbox({ id: found.id, slug }, who.id)
    revalidatePath(`/spaces/${slug}`)
    return { ok: true, slug }
  } catch (err) {
    log.warn('sandbox.reset_failed', { profileId: who.id, error: briefError(err) })
    return { ok: false, error: FAILED }
  }
}
