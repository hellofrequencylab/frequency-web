// /finish/<feature> (LIVE-2481): where a feature builder's sign-in lands. It saves the hold (the draft the visitor
// built before they had an account) into the real feature under their own session, drops the hold, and sends them
// back to the builder page, which shows what they made and what they could build next. A visit with no session goes
// to sign-in and comes back here; a visit with no hold just opens the builder.
//
// SCAN-1368: when this browser has no hold (the link was opened somewhere else, or a reminder email brought them here),
// the draft the visitor saved under their address is read from the server, for the session's OWN address only, so a
// draft is only ever saved into the account of the person whose address it was claimed under.

import { NextResponse, type NextRequest } from 'next/server'
import { getMyProfileId } from '@/lib/auth'
import { feature as featureEntry, finishHref, isFeatureId } from '@/lib/feature-builder/catalog'
import { needsPublicationReview } from '@/lib/feature-builder/publication'
import { applyFeature } from '@/lib/feature-builder/apply'
import { clearFeatureHold, readFeatureHold } from '@/lib/feature-builder/hold'
import { markFeatureDraftFinished, readOpenFeatureDraft } from '@/lib/feature-builder/draft-io'
import { createClient } from '@/lib/supabase/server'
import { track } from '@/lib/analytics/track'
import { safeNextPath } from '@/lib/auth/safe-next'

export const dynamic = 'force-dynamic'

/** The signed-in session's own address, or null. */
async function sessionEmail(): Promise<string | null> {
  try {
    const { data } = await (await createClient()).auth.getUser()
    return data.user?.email?.trim().toLowerCase() || null
  } catch {
    return null
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ feature: string }> }) {
  const profileId = await getMyProfileId()
  const { feature } = await params
  if (!isFeatureId(feature)) return NextResponse.redirect(new URL('/', request.url))
  if (!profileId) return NextResponse.redirect(new URL(`/sign-in?next=${encodeURIComponent(finishHref(feature))}`, request.url))
  // Registry hrefs are in-app paths; safeNextPath holds that, so every redirect below stays on this
  // site even if a registry entry is ever mistyped (Aikido 1597246493).
  const page = safeNextPath(featureEntry(feature).href) || '/'
  const hold = await readFeatureHold()
  const email = await sessionEmail()
  const held = hold && hold.feature === feature ? hold.draft : null
  const draft = held ?? (email ? await readOpenFeatureDraft(email, feature) : null)
  if (!draft) {
    // A draft saved part way (the builder's "Save my draft") opens the builder with what they typed, to finish there.
    const partial = !held && email ? await readOpenFeatureDraft(email, feature, { partial: true }) : null
    return NextResponse.redirect(new URL(partial ? `${page}?resume=1` : page, request.url))
  }
  // Signing in confirms an account. Public posts need a separate decision under that identity.
  if (needsPublicationReview(feature)) return NextResponse.redirect(new URL(`${page}?review=1`, request.url))
  const result = await applyFeature(profileId, feature, draft)
  if (!result.ok) return NextResponse.redirect(new URL(`${page}?e=save`, request.url))
  if (held) await clearFeatureHold()
  // The reminders stop: the draft is the real feature now.
  if (email) await markFeatureDraftFinished(email, feature)
  // SCAN-1368: the end of the quick builder funnel. A failed write never stops the hand-over.
  await track('featurebuilder.finished', { feature, via: held ? 'link' : 'saved_draft' }, profileId).catch(() => false)
  return NextResponse.redirect(new URL(`${page}?done=1`, request.url))
}
