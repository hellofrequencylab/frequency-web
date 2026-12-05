// Focus mode: the simplified Frequency (owner, 2026-12-05).
//
// The member app is cut down to Events (map, list, page, RSVP, create), a profile, and
// points for attending. Everything else is hidden from navigation and its pages redirect
// to /events. Nothing is deleted here and no table is touched: flip FOCUS_MODE to false
// and the full app comes back. Code for the cut areas is removed in later passes.

export const FOCUS_MODE = true

/** Where a member lands: the signed-in front door, the logo, and every cut page. */
export const FOCUS_HOME = '/events'

/** Member-facing route prefixes that are cut. A path matches on a whole segment, so
 *  `/market` does not catch `/marketing`. Admin, API, auth, legal and help routes are untouched. */
export const CUT_PREFIXES: readonly string[] = [
  // Social and messaging
  '/feed',
  '/nearby',
  '/circles',
  '/channels',
  '/messages',
  '/inbox',
  '/network',
  '/connections',
  '/friends',
  '/meet',
  // Quest, gems and the old game layer
  '/crew',
  '/journeys',
  '/practices',
  '/journal',
  '/hunts',
  '/rewards',
  '/on-air',
  // QR codes and scanning
  '/codes',
  '/scan',
  '/events/scan',
  // Learning and media
  '/library',
  '/training',
  '/courses',
  '/podcasts',
  // Commerce and listings
  '/marketplace',
  '/market',
  '/classifieds',
  '/housing',
  '/store',
  '/cart',
  '/partners',
  // Growth tooling and extras
  '/outreach',
  '/launch',
  '/spotlight',
  '/entry-points',
]

/** Is this path (or href) one of the cut areas? Query and hash are ignored. */
export function isCutPath(path: string | undefined | null): boolean {
  if (!FOCUS_MODE || !path) return false
  const p = path.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
  return CUT_PREFIXES.some((pre) => p === pre || p.startsWith(pre + '/'))
}
