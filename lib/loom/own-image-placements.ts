import type { AssetUsageResult } from '@/lib/library/usage'

type Usage = Extract<AssetUsageResult, { ok: true }>

// Usage spans other Spaces and the global site. Only expose the local page
// names to the Space operator. Never pass through a URL, record ID or draft text.
export function ownImagePlacements(spaceId: string, usage: Usage) {
  const placements: { name: string; live: boolean }[] = []
  if (!spaceId || spaceId.includes(':')) return placements
  for (const place of usage.places) {
    // placeForUsageRow uses store:space-id:doc-key:live-or-draft.
    const [store, owner, ...tail] = place.key.split(':')
    if (owner !== spaceId || tail.length < 2) continue
    const version = tail.pop()
    if (version !== (place.live ? 'live' : 'draft')) continue
    if (store === 'space_layout') {
      placements.push({ name: 'Space profile', live: place.live })
    } else if (store === 'space_page') {
      const page = tail.join(':')
      if (!page) continue
      placements.push({ name: page === 'home' ? 'Home page' : page, live: place.live })
    }
  }
  return placements
}
