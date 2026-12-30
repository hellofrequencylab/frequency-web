import { StudioFeatures } from '@/components/frequency/site/pages/tools/feature-points'
import { getCachedViewerProfile } from '@/lib/auth'
import { GuestStudio } from '@/components/frequency/site/pages/tools/guest-studio'

export const metadata = {
  title: 'Mind Map Maker From Text | Mindmap Studio',
  description:
    'Paste an outline, rearrange branches and download an image or an editable map without signing in.',
  alternates: { canonical: '/tools/mindmap' },
}

export default async function PublicMapPage() {
  const viewer = await getCachedViewerProfile()
  return (
    <GuestStudio
      features={<StudioFeatures id="maps" />}
      owner={
        viewer
          ? {
              id: viewer.id,
              name: viewer.handle ? '@' + viewer.handle : viewer.display_name || 'Your Frequency account',
            }
          : null
      }
    />
  )
}
