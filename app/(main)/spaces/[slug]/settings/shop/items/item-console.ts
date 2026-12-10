import 'server-only'
import { notFound } from 'next/navigation'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess, getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { isConsoleSpaceType } from '@/lib/spaces/types'
import { readStorefrontConfig } from '@/lib/spaces/storefront'

// THE ITEM EDITOR PAGES' GATE (LIVE-3293). items/new and items/[id] answer to exactly the gate the Shop
// console page applies (settings/shop/page.tsx): a manager of a Business-type Space whose `shop`
// function is on for their role, or a staff previewer, who reads with every write turned off. Writes
// re-gate in shop-actions.ts regardless, since server actions are addressable on their own.
export async function resolveItemConsole(slug: string) {
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null
  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()
  const { canManage, staffViewing } = await resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)
  if (!canManage && !staffViewing) notFound()
  if (!isConsoleSpaceType(space.type)) notFound()
  const caps = await getSpaceCapabilities(space, viewerProfileId)
  if (!staffViewing && !spaceFunctionAccess(space, 'shop', caps.role)) notFound()
  return {
    space,
    readOnly: !canManage && staffViewing,
    consoleHref: `/spaces/${slug}/settings/shop`,
    brandName: space.brandName ?? space.name,
    shopTabPublished: readStorefrontConfig(space.preferences).published,
  }
}
