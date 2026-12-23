import 'server-only'
import type { CallerProfile } from '@/lib/auth'
import { chartResonanceMembersOn } from '@/lib/resonance/chart-flag'
import { getCallerProfile } from '@/lib/auth'
import { isConsoleSpaceType } from '@/lib/spaces/types'
import { listManagedSpaces } from '@/lib/spaces/managed'
import { getSpaceVisibility, getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess, getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { usableSpaceFunctions } from '@/lib/spaces/functions'
import { spacePlanTab } from '@/lib/collective/partners'
import { collectiveNetworkOpen } from '@/lib/collective/network'
import { networkToolsAccess } from '@/lib/collective/network-tools-store'
import { isSpaceTeamMember } from '@/lib/spaces/operated'
import { conciergeAvailable } from '@/lib/concierge/published-questions'
import { memberCardsEnabled } from '@/lib/member-cards/store'
import { spaceAutomationAllowed } from '@/lib/spaces/automation-access'
import { featureKeyForFunction, spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { isNetworkPlan } from '@/lib/collective/member-spaces'
import { resolveSpaceMenu } from '@/lib/admin/modules/space-menu'
import { readModuleMenuPrefs } from '@/lib/spaces/module-menu'
import { spaceApps, type Destination, type ProductId } from '@/lib/apps/products'

// Only expose destinations resolved for this member from the current Space menu.
export async function loadSpaceApps(slug: string, expectedId: string, caller: CallerProfile) {
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space || space.id !== expectedId || !isConsoleSpaceType(space.type)) return null
  const access = await resolveSpaceManageAccess(space, caller.id, caller.webRole)
  if (!access.canManage) return null
  const caps = await getSpaceCapabilities(space, caller.id)
  const allowed = usableSpaceFunctions(space, caps.role, false)
  const usable = new Set(allowed)
  const [network, shared, automation] = await Promise.all([
    isNetworkPlan(space.plan) ? networkToolsAccess(space.id, caller.id) : null,
    usable.has('crm') && isSpaceTeamMember(caller.id, space.id),
    usable.has('crm') && spaceAutomationAllowed(space),
    ...allowed.filter(fn=>featureKeyForFunction(fn)).map(async fn=>{
      if (!await spaceFunctionAccessLive(space,fn,caps.role,space.plan)) usable.delete(fn)
    }),
  ])
  const modules = resolveSpaceMenu({
    canUse: fn => usable.has(fn), canManageMenu: caps.canManageMembers,
  }, readModuleMenuPrefs(space.preferences)).filter(m =>
    (m.id !== 'space.automation' || automation) && (m.id !== 'space.shared' || shared),
  )
  return {
    entries: spaceApps(space.slug, modules, {
      owner: space.ownerProfileId===caller.id, spaceId: space.id, profile: usable.has('profile'),
      nonprofit: space.type==='nonprofit', manageMenu: caps.canManageMembers,
      cards: caps.canEditProfile && memberCardsEnabled(),
      reports: caps.canManageMembers && chartResonanceMembersOn(),
      partners: spacePlanTab(space)==='partners',
      chapters: !!network,
      // The page itself 404s when the Network is closed or off-network, and visitors cannot open a private Space.
      networkPage: !!network && collectiveNetworkOpen(space) && await getSpaceVisibility(space.slug) === 'network',
      concierge: conciergeAvailable(space),
    }),
    home: '/spaces/' + encodeURIComponent(space.slug) + '/manage',
  }
}

// An unambiguous owner gets a direct shortcut. With multiple Spaces the
// launcher is the place to choose. Do not silently choose the first Space.
export async function singleSpaceLinks() {
  const [caller, managed] = await Promise.all([getCallerProfile(), listManagedSpaces()])
  const spaces = managed.filter(s=>isConsoleSpaceType(s.type))
  if (!caller || spaces.length !== 1) return
  const { slug, id } = spaces[0]
  const view = await loadSpaceApps(slug, id, caller)
  if (!view) return
  return { launcher:'/apps?space='+encodeURIComponent(slug), entries:spaceDestinations(view.entries) }
}

export function spaceDestinations(entries: Destination[]) {
  const targets: Partial<Record<ProductId,string>> = {}
  for (const item of entries) {
    if (item.section === 'Included') continue
    if (item.id === 'messages') {
      // A Space with access to only Sales Flow must never be offered Inbox.
      targets.messages = item.links?.find(link=>link.label==='Inbox')?.href
      targets.sales = item.links?.find(link=>link.label==='Sales Flow')?.href
    } else targets[item.id as ProductId] = item.href
  }
  return targets
}
