import { getMemberContext } from '@/lib/ai/memory'

// Only the consent-gated memory record can authorize a personal opening. When
// opted out, erased or unavailable, keep the tour generic and Explore unchanged.
export async function welcomeProfile(profile: { id: string; display_name: string | null; meta: unknown }) {
  const memory = await getMemberContext(profile.id)
  if (!memory) return null
  const { facts } = memory
  const persona = (profile.meta as { persona?: unknown } | null)?.persona
  const interests = facts.interests ?? []
  return {
    firstName: profile.display_name?.trim().split(/\s+/)[0] || null,
    intent: facts.goals?.at(-1) ?? null,
    interests: interests.join(', ') || null,
    location: facts.neighborhood ?? null,
    persona: typeof persona === 'string' ? persona : null,
    circleInterests: interests,
  }
}
