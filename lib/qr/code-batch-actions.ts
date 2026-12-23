'use server'

import { getCallerProfile } from '@/lib/auth'
import { getCurrentTeamAccess } from '@/lib/spaces/team-access'
import { ok, fail, type ActionResult } from '@/lib/action-result'
import { spaceCodeLimit } from './space-codes'
import { createCodesWithinCap } from './code-quota'
import { isValidTargetUrl } from './codes'
import { parseCodeRows, pointsToCode } from './code-batch'

// One database insert for the entire set. Retry uses the same slugs. A lost
// response can be reconciled only for this caller, Space and exact batch.
export async function addSpaceCodeBatch(
  spaceId: string, text: string, batchId: string,
): Promise<ActionResult<string[]>> {
  if (typeof spaceId !== 'string' || !spaceId || typeof text !== 'string' ||
      typeof batchId !== 'string' || !/^[0-9a-f]{16}$/.test(batchId)) return fail('Check the code list.')
  const parsed = parseCodeRows(text)
  if (parsed.errors.length || !parsed.rows.length) return fail(parsed.errors[0] ?? 'Add a code first.')
  try {
    const caller = await getCallerProfile()
    if (!caller?.id) return fail('Sign in to add codes.')
    const access = await getCurrentTeamAccess(spaceId, 'qr')
    if (!access?.canEditProfile || access.actor !== caller.id) {
      return fail('You cannot add codes in this Space.')
    }
    const codes = parsed.rows.map((r, index) => ({
      slug: batchId + '-' + (index + 1), title: r.title, target_url: r.targetUrl,
    }))
    for (const code of codes) {
      if (!isValidTargetUrl(code.target_url)) return fail('Check the destinations.')
      if (codes.some(({ slug }) => pointsToCode(code.target_url, slug))) {
        return fail('Choose destinations outside this batch.')
      }
    }
    // The count, the retry check and the insert are one locked database call.
    const cap = await spaceCodeLimit(spaceId, access.space.ownerProfileId)
    const latest = await getCurrentTeamAccess(spaceId, 'qr')
    if (!latest?.canEditProfile || latest.actor !== caller.id || latest.space.ownerProfileId !== access.space.ownerProfileId)
      return fail('You cannot add codes in this Space.')
    const result = await createCodesWithinCap({ spaceId, ownerId: caller.id, cap, codes })
    if (result.status === 'over_cap') {
      return fail('This batch exceeds your code allowance. Remove some rows and try again.')
    }
    if (result.status === 'slug_taken') {
      return fail('Some of these links already exist. Refresh your codes before continuing.')
    }
    if (result.status === 'failed') return fail('Could not verify this batch. Retry without changing the list.')
    return ok(result.ids)
  } catch {
    return fail('Could not confirm the batch. Retry without changing the list.')
  }
}
