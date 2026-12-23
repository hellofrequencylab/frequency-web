import 'server-only'
import { getSpaceById } from './store'
import { getMembershipOf, getMyMembership, type MyMembership } from './memberships'
import { grantsSpaceBenefit } from './membership-benefit-status'

/** Build from the stored resource on the server. A null tier means any active
 * member, not public access. An explicit cutoff belongs to the resource.
 * Memberships have no reliable paid-through date, so recheck on each use. */
type BenefitScopeRule = {
  spaceId: string
  tierId: string | null
  expiresAt: string | null
  allowCollective?: boolean
}

type Decision = { allowed: boolean; expiresAt: string | null }

/** Only the membership part of authorization. Resource visibility, bans and
 * audience restrictions must still pass. Never trust a cached decision. */
export async function mySpaceBenefit(rule: BenefitScopeRule): Promise<Decision> {
  return decideSpaceBenefit(rule, () => getMyMembership(rule.spaceId))
}

/**
 * The same decision for a NAMED person, for the callers that have no session to ask: a scheduled
 * job, or a reader that is handed the member it reads for (the Journey Library and its crons). The
 * profile id must come from the server's own records, never from a request. Same rule, same
 * refusals, and the same "ask again on every use".
 */
export async function spaceBenefitFor(profileId: string, rule: BenefitScopeRule): Promise<Decision> {
  if (typeof profileId !== 'string' || !profileId.trim()) return { allowed: false, expiresAt: null }
  return decideSpaceBenefit(rule, () => getMembershipOf(rule.spaceId, profileId))
}

async function decideSpaceBenefit(rule: BenefitScopeRule, readMember: () => Promise<MyMembership | null>): Promise<Decision> {
  const { spaceId, tierId, expiresAt } = rule
  const denied = { allowed: false, expiresAt: null }
  if (!spaceId?.trim() || (tierId !== null && !tierId?.trim())) return denied
  const cutoff = expiresAt === null ? Infinity : Date.parse(expiresAt)
  if (!(cutoff > Date.now()) || (expiresAt !== null && !/(Z|[+-]\d\d:\d\d)$/.test(expiresAt))) return denied
  try {
    const space = await getSpaceById(spaceId)
    if (!space || space.id !== spaceId || space.status !== 'active') return denied
    const member = await readMember()
    if (!member || !grantsSpaceBenefit(member.status)) return denied
    if (member.source !== 'own' && !(rule.allowCollective === true && member.source === 'collective' && member.via?.spaceId)) return denied
    if (tierId !== null && member.tierId !== tierId) return denied
    if (Date.now() >= cutoff) return denied
    return { allowed: true, expiresAt }
  } catch {
    return denied
  }
}
