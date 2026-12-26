import 'server-only'
import { publishedWebsiteSnapshot } from '@/lib/sites/editor/state'
import { inheritFromNetwork } from '@/lib/sites/network-inheritance'
import { readSpaceMembershipFresh } from '@/lib/spaces/membership'
import { readProfilePages } from '@/lib/spaces/profile-pages'
import { getPublicSpaceBySlugOrThrow } from '@/lib/spaces/store'
import type { Space } from '@/lib/spaces/types'
import { isNetworkPlan } from './member-spaces'
import { readToolsSpace } from './network-tools-store'

type SiteRef = Pick<Space, 'id' | 'slug'>
const unavailable = 'Site settings could not be verified.'
const fields = (space: Space) => {
  const prefs = space.preferences as Record<string, unknown> | null
  return [space.brandLogoUrl, space.brandAccent, prefs?.siteFooter, prefs?.siteStyle, prefs?.theme]
}
const pageIds = (space: Space) => new Set((publishedWebsiteSnapshot(space.preferences)?.pages
  ?? readProfilePages(space.preferences)).map(page => page.slug))

/** Compare with the actual site resolver. Expose origins and counts only, never the
 * Network's settings blobs, page documents, unpublished copy or sibling lists. */
export function chapterSiteRecord(local: Space, parent: Space): string {
  if (local.id === parent.id || local.parentId !== parent.id || parent.parentId || !isNetworkPlan(parent.plan)
    || local.status !== 'active' || parent.status !== 'active' || local.type === 'root' || parent.type === 'root'
    || !parent.ownerProfileId || local.ownerProfileId !== parent.ownerProfileId) return unavailable
  const effective = inheritFromNetwork(local, parent)
  const mine = fields(local)
  const merged = fields(effective)
  const names = ['logo', 'accent', 'footer', 'site style', 'theme']
  const own = names.filter((_, i) => !!mine[i])
  const inherited = names.filter((_, i) => !mine[i] && !!merged[i])
  const taken = pageIds(local)
  const additional = [...pageIds(effective)].filter(slug => !taken.has(slug)).length
  return [
    own.length ? `This location sets its ${own.join(', ')}.` : '',
    inherited.length ? `The Network supplies the ${inherited.join(', ')}.` : '',
    additional ? `${additional} additional ${additional === 1 ? 'page comes' : 'pages come'} from the Network.` : '',
  ].filter(Boolean).join(' ') || 'This location uses the default site settings.'
}

/** For the already authorized Network area. Read public sites only, with bounded parallelism. */
export async function chapterSiteRecords(parent: SiteRef, chapters: SiteRef[]): Promise<Record<string, string>> {
  const result: Record<string, string> = {}
  if (!chapters.length) return result
  const base = await getPublicSpaceBySlugOrThrow(parent.slug).catch(() => null)
  for (let i = 0; i < chapters.length; i += 4) {
    await Promise.all(chapters.slice(i, i + 4).map(async chapter => {
      result[chapter.id] = unavailable
      if (!base || base.id !== parent.id) return
      try {
        const local = await getPublicSpaceBySlugOrThrow(chapter.slug)
        if (local?.id === chapter.id) result[chapter.id] = chapterSiteRecord(local, base)
      } catch { /* Keep the failure visible without disabling leader management. */ }
    }))
  }
  return result
}

/** A chapter leader may see just this chapter's site summary. No access to the parent console. */
export async function localChapterSiteRecord(local: Space, callerId: string | null): Promise<string | null> {
  if (!local.parentId || !callerId || local.status !== 'active') return null
  if (callerId !== local.ownerProfileId) {
    const membership = await readSpaceMembershipFresh(local.id, callerId)
    if (membership?.status !== 'active' || membership.role !== 'admin') return null
  }
  const parent = await readToolsSpace(local.parentId)
  if (!parent || parent.parent_id || !parent.owner_profile_id || parent.owner_profile_id !== local.ownerProfileId
    || !isNetworkPlan(parent.plan) || parent.status !== 'active' || parent.type === 'root' || local.type === 'root') return null
  return (await chapterSiteRecords(parent, [local]))[local.id]
}
