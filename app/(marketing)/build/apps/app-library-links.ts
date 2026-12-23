import { getBuildViewer } from '@/lib/build-access/store'
import { chartResonanceMembersOn } from '@/lib/resonance/chart-flag'
import { singleSpaceLinks } from '@/lib/apps/space-launcher'
import { huntSwitchOn } from '@/lib/hunts/flags'
import { myApps } from '@/lib/apps/products'
import type { Links } from '@/components/frequency/site/pages/app-studio/app-overviews'

// Call only after the Apps gate. Resolve both workspaces with their existing permissions.
export async function appLibraryLinks(resolvedSpace?: Links['space']): Promise<Links> {
  const [{ isStaff, openable }, space] = await Promise.all([getBuildViewer(), resolvedSpace ?? singleSpaceLinks()])
  // Only direct links available to a baseline signed-in member. The launcher
  // resolves Space permissions, feature flags and elevated access separately.
  const entries = Object.fromEntries(
    myApps({ charts: chartResonanceMembersOn(), team: false, trails: huntSwitchOn('authoring') })
      .filter((app) => (app.section !== 'Included' || app.id === 'maps' || app.id === 'listen') && app.id !== 'market')
      .map((app) => [app.id, app.href]),
  )
  return {
    library: '/build',
    planner: isStaff || openable.has('app-catalog') ? '/build/app-catalog' : '/pricing',
    map: isStaff || openable.has('system-map') ? '/build/system-map' : undefined,
    launcher: '/apps',
    audit: '/build/apps/spaces-audit',
    entries, space,
  }
}
