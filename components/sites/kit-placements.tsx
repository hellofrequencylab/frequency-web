import { kitPlacementCss, publishedKitLayout } from '@/lib/sites/theme-sections'

// Kit placements (LIVE-4638): the sheet that moves the elements an owner placed on a private theme kit's sections in the website
// editor. Server only, CSS only; nothing at all is drawn while no kit section has a placement. The editor removes it from its
// preview frame (data-kit-placements) and draws the draft's own sheet instead.
export function KitPlacements({ preferences }: { preferences: unknown }) {
  const css = kitPlacementCss(publishedKitLayout(preferences))
  return css ? <style data-kit-placements="">{css}</style> : null
}
