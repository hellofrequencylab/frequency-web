'use server'

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { proposeAndConfirmCreate } from '@/lib/ai/vera/create-entity'
import { existingProgramDraft, remixTemplate } from '@/lib/circles/remix'
import { academySpace, academyStarters } from '@/lib/programs/academy'
import { houseProgramByStarter } from '@/lib/programs/house-programs'
import { checkSpaceCircleMeter } from '@/lib/spaces/counted-meters'
import { CircleCapacityError, SPACE_CIRCLES_FULL_MESSAGE } from '@/lib/circles/capacity'

export async function adoptProgram(spaceSlug: string, starterSlug: string): Promise<{ href: string } | { error: string }> {
  const caller = await getCallerProfile()
  if (!caller) return { error: 'Sign in to start a Circle.' }
  if (typeof spaceSlug !== 'string' || !spaceSlug || typeof starterSlug !== 'string' || !houseProgramByStarter(starterSlug)) {
    return { error: 'Choose a Space and a Frequency Starter.' }
  }
  const space = await academySpace(caller.id, spaceSlug)
  if (!space) return { error: 'Choose a Space where you can manage Programs.' }
  const template = (await academyStarters()).find((t) => t.slug === starterSlug)
  if (!template) return { error: 'That Starter is unavailable.' }
  const meter = await checkSpaceCircleMeter(space.id)
  const program = { spaceId: space.id, starterSlug, resumeOnly: !meter.ok }
  if (!meter.ok && !(await existingProgramDraft(caller.id, template.id, program))) return { error: meter.error }

  const result = await proposeAndConfirmCreate({
    entity: 'circle',
    draft: { name: template.name },
    spaceId: space.id,
    rationale: 'Academy. A Space editor selected a Frequency Starter for a private Circle draft.',
    commit: async ({ actorProfileId, spaceId }) => {
      if (actorProfileId !== caller.id || spaceId !== space.id) throw new Error('Please choose your Space again.')
      try {
        return await remixTemplate({
          profileId: actorProfileId,
          templateId: template.id,
          program,
        })
      } catch (err) {
        // The count under the Space's lock found the last place taken by someone else's request.
        if (err instanceof CircleCapacityError) {
          const full = await checkSpaceCircleMeter(space.id)
          throw new Error(full.ok ? SPACE_CIRCLES_FULL_MESSAGE : full.error)
        }
        throw new Error('Could not open this draft. Check your Space’s Circles and try again.')
      }
    },
  })
  if ('error' in result) return { error: result.error }
  revalidatePath('/academy')
  revalidatePath('/circles')
  revalidatePath('/lead')
  revalidatePath(`/spaces/${space.slug}/manage/circles`)
  return { href: `/circles/${encodeURIComponent(result.data.slug)}/edit` }
}
