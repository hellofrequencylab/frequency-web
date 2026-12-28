import 'server-only'

// WHO IS A REAL PERSON (LIVE-4519). Reads every profile's facts once per request and classifies it with
// classifyPerson (lib/metrics/core.ts). Profiles never hold an email, so the sign-in records are read for
// the address and whether it was ever confirmed: the 2026-12-14 sign-up bot left 13 accounts that never
// confirmed, and our own test accounts sign in with our own addresses.
//
// authz-delegated: server-only, service-role; every caller is a staff-gated admin page or Today card.
// Nothing here takes an id from a person, and only classes leave this file, never an address.

import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { isInternalAddress } from '@/lib/comms/internal-addresses'
import { isPlatformAccount } from '@/lib/events/platform-credit'
import { classifyPerson, isTestDomain, type PersonClass } from './core'

const PAGE = 1000
const MAX_PAGES = 50

interface PeopleClasses {
  byProfile: ReadonlyMap<string, PersonClass>
  /** False when the sign-in records could not be read: test and unconfirmed accounts then count as real. */
  signInsRead: boolean
}

/** True when a guest address (an RSVP with no account) is ours or a made-up test address. */
export function isOwnOrTestAddress(email: string | null | undefined): boolean {
  return isInternalAddress(email) || isTestDomain(email)
}

export const loadPeopleClasses = cache(async (): Promise<PeopleClasses> => {
  const db = createAdminClient()

  // SEC-075: a read that stops at MAX_PAGES without a short last page is not the whole list. Profiles it
  // left out would read as unknown, and a capped sign-in read would call every unread account confirmed and
  // real, so a capped profile read throws and a capped sign-in read counts as not read at all.
  const profiles: Array<{ id: string; auth_user_id: string | null; handle: string | null; is_system: boolean | null; web_role: string | null }> = []
  let profilesWhole = false
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await db.from('profiles').select('id, auth_user_id, handle, is_system, web_role').order('id', { ascending: true }).range(page * PAGE, page * PAGE + PAGE - 1)
    if (error) throw new Error(error.message)
    profiles.push(...(data ?? []))
    if ((data ?? []).length < PAGE) { profilesWhole = true; break }
  }
  if (!profilesWhole) throw new Error(`profiles read stopped at ${MAX_PAGES * PAGE} rows; refusing a partial list of people`)

  const { data: team } = await db.from('team_members').select('profile_id, role')
  const superStaff = new Set((team ?? []).filter((t) => t.role === 'owner' || t.role === 'admin').map((t) => t.profile_id as string))

  const signIns = new Map<string, { email: string | null; confirmed: boolean }>()
  let signInsRead = false
  try {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: PAGE })
      if (error) throw error
      const users = data?.users ?? []
      for (const u of users) signIns.set(u.id, { email: u.email ?? null, confirmed: !!u.email_confirmed_at || !!u.phone_confirmed_at })
      if (users.length < PAGE) { signInsRead = true; break }
    }
  } catch {
    signInsRead = false
  }

  const byProfile = new Map<string, PersonClass>()
  for (const p of profiles) {
    const signIn = p.auth_user_id ? signIns.get(p.auth_user_id) : undefined
    byProfile.set(p.id, classifyPerson({
      isSystem: p.is_system === true || isPlatformAccount(p.handle),
      webRole: p.web_role,
      superStaff: superStaff.has(p.id),
      testAddress: isOwnOrTestAddress(signIn?.email),
      emailConfirmed: signInsRead && signIn ? signIn.confirmed : null,
    }))
  }
  return { byProfile, signInsRead }
})
