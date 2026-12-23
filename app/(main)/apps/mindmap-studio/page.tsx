import type { Metadata } from 'next'
import { requireProfileId } from '@/lib/auth'
import { FocusTemplate } from '@/components/templates'
import { MindmapStudio } from '@/components/mindmap-studio/studio'
import { SharedMapView } from '@/components/mindmap-studio/shared-view'
import { spaceColors } from '@/lib/mindmap-studio/space-colors'
import { sharedMap } from '@/lib/mindmap-studio/private-maps'

// A view link carries its secret in the address, so it must not leak through a referrer.
export const metadata: Metadata = { title: 'Mindmap Studio', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default async function MindmapPage({ searchParams }: { searchParams: Promise<{ shared?: string | string[] }> }) {
  const profileId = await requireProfileId()
  const { shared } = await searchParams
  if (shared !== undefined) {
    // Checked on every request: a link that was turned off stops opening at once.
    const found = typeof shared === 'string' ? await sharedMap(shared) : null
    return (
      <FocusTemplate width="full" adminBar={false} back={{ href: '/apps/mindmap-studio', label: 'Mindmap Studio' }}
        title={found ? found.title : 'This link is not available'}
        description={found ? 'A map shared with you to view.' : 'It may have been turned off, or the map was removed. Ask the owner for a new link.'}>
        {found && <SharedMapView map={found.map} savedAt={found.savedAt} />}
      </FocusTemplate>
    )
  }
  return (
    <FocusTemplate width="full" adminBar={false} back={{ href: '/apps', label: 'My apps' }} title="Mindmap Studio" accent
      description="Answer a few questions and see your business, product or project as a map.">
      <MindmapStudio key={profileId} profileId={profileId} colors={await spaceColors(profileId)} />
    </FocusTemplate>
  )
}
