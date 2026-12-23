'use server'

import { headers } from 'next/headers'
import { getMyProfileId } from '@/lib/auth'
import { rateLimitOk } from '@/lib/rate-limit'
import { z } from 'zod'
import { parseInput } from '@/lib/validation'
import { saveOfferAnswer } from '@/lib/crm/lead-capture'
import { readOfferAsk } from '@/lib/qr/offer-ask'
import { offerAskPath, offerConsentWording, offerOnwardPath } from '@/lib/qr/offer-ask-copy'

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const answer = z.object({
  slug: z.string().trim().min(1).max(200),
  medium: z.enum(['qr', 'nfc']),
  email: z.string().trim().toLowerCase().max(254),
  /** The box on the page. It starts empty, and only a tick makes this true. */
  agreed: z.boolean(),
  /** Honeypot: off screen, so only a machine fills it. */
  company: z.string().max(500),
})

/**
 * Save what a person answered on an offer code, then send them on to the offer. The offer opens either way.
 * Only a tick puts the email on the Space's mailing list.
 */
// authz-ok: anonymous by design. The Space comes only from the code's own row (readOfferAsk), never the browser;
// the honeypot and the per-IP limit sit above the write, and a signed-in member's email comes from their account.
export async function answerOffer(input: {
  slug: string
  medium: 'qr' | 'nfc'
  email: string
  agreed: boolean
  company: string
}): Promise<{ to: string } | { error: string }> {
  const { slug, medium, email, agreed, company } = parseInput(answer, input)
  const to = offerOnwardPath(slug, medium)
  if (company.trim()) return { to }

  const profileId = await getMyProfileId()
  if (!profileId) {
    if (email && !EMAIL_RE.test(email)) return { error: 'Check that email address and try again.' }
    if (agreed && !email) return { error: 'Add your email so they know where to write, or untick the box.' }
  }
  // Nothing was given and nothing was agreed to, so there is nothing to save.
  if (!agreed && (profileId || !email)) return { to }

  const hdrs = await headers()
  const ip = hdrs.get('x-forwarded-for')?.split(',')[0]?.trim() || hdrs.get('x-real-ip') || 'unknown'
  if (!(await rateLimitOk('offer_answer', ip, 8, '10 m'))) {
    return { error: 'Too many tries. Give it a few minutes, or open the offer without this.' }
  }

  const ask = await readOfferAsk(slug, profileId)
  if (ask) {
    await saveOfferAnswer({
      spaceId: ask.spaceId,
      codeId: ask.codeId,
      capturedByProfileId: ask.ownerProfileId,
      profileId,
      email: profileId ? null : email,
      agreed,
      wording: offerConsentWording(ask.spaceName),
      pagePath: offerAskPath(slug),
    })
  }
  return { to }
}
