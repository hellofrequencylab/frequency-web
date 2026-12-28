// EMAIL-200: Frequency's own emails (the root Space) in the Email app. Pure helpers; the reads and sends are in
// platform-email.ts. A platform email's audience is its `segment` (members, site sign-ups, a hand-picked set),
// never a Space list, and it sends the platform way (approval, the email check, the personal-list rule).
import { parseSegmentKey } from '@/lib/studio/campaigns'
import { isQuietSegment } from '@/lib/email-studio/quiet'

export interface PlatformList {
  key: string
  label: string
}

/** The lists Review offers for a platform email: every builtin and trait segment except the quiet ones, which the
 *  daily trigger sends (Send now refuses them). */
export function platformReviewLists(options: PlatformList[]): PlatformList[] {
  return options.filter((o) => !isQuietSegment(o.key))
}

/** The words for a stored segment that may not be on the list (a hand-picked set from the CRM, an event's guests). */
export function platformListLabel(segment: string | null, options: PlatformList[]): string {
  if (!segment) return 'No list picked yet'
  const hit = options.find((o) => o.key === segment)
  if (hit) return hit.label
  const parsed = parseSegmentKey(segment)
  if (parsed.kind === 'profiles' || parsed.kind === 'contacts') {
    const n = parsed.ids.length
    return n === 1 ? 'One person picked by hand' : `${n} people picked by hand`
  }
  if (parsed.kind === 'event') return 'People going to an event'
  if (parsed.kind === 'place') return 'Members of a place'
  return 'A list that is no longer offered'
}
