import 'server-only'
import { cookies } from 'next/headers'
import { CONSENT_COOKIE, parseConsentChoice } from '@/lib/consent/cookie-consent'
import { FIRST_TOUCH_COOKIE, FIRST_TOUCH_MAX_AGE, decodeFirstTouch } from '@/lib/attribution/first-touch'
import { isCodeLive } from '@/lib/qr/codes'
import { createAdminClient } from '@/lib/supabase/admin'

/** Optional reporting metadata only. Never authorize a visit or award credit from a cookie.
 * The Space must own the QR code. Do not copy arbitrary landing URLs, terms or ad identifiers. */
export async function readBookingReferral(spaceId: string) {
  if (!spaceId) return null
  try {
    const jar = await cookies()
    if (parseConsentChoice(jar.get(CONSENT_COOKIE)?.value) !== 'granted') return null
    const touch = decodeFirstTouch(jar.get(FIRST_TOUCH_COOKIE)?.value)
    const code = touch?.code
    if (!touch || typeof code !== 'string' || !/^[a-z0-9_-]{1,100}$/i.test(code)
      || touch.landing !== '/q/' + code || touch.utm?.source !== 'qr_scan' || typeof touch.ts !== 'string') return null
    const at = Date.parse(touch.ts)
    const age = Date.now() - at
    if (!Number.isFinite(at) || new Date(at).toISOString() !== touch.ts || age < 0 || age > FIRST_TOUCH_MAX_AGE * 1000) return null
    const { data, error } = await createAdminClient().from('qr_codes')
      .select('space_id,slug,source_tag,active,valid_from,valid_until')
      .eq('space_id', spaceId).eq('slug', code).maybeSingle()
    if (error || !data || data.space_id !== spaceId || data.slug !== code || !isCodeLive(data, at)) return null
    const campaign = data.source_tag
    return {
      ts: touch.ts, landing: '/q/' + code, code,
      utm: { source: 'qr_scan', ...(campaign && campaign === touch.utm.campaign && /^[a-z0-9_-]{1,100}$/i.test(campaign) ? { campaign } : {}) },
    }
  } catch {
    // Unavailable consent, cookie or lookup must never prevent confirmation.
    return null
  }
}
